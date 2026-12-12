import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import { basename, join, resolve } from "node:path";
import { isBusy } from "../../electron/diagnostics/lag-probe-format";
import { renderLagReport, type WorkloadInfo } from "../../electron/diagnostics/lag-report";
import { loadRuns } from "./load-runs";

const desktopDir = resolve(__dirname, "../..");
const LOAD_SAMPLE_MS = 3_000;

export const DEFAULT_RUNS = 3;

export type WorkloadSize = "full" | "smoke";

/** Machine load before a run; pi-gui is not running then, so every CPU cycle used is another program's. */
export interface MachineLoadSample {
  readonly load1: number;
  readonly cores: number;
  readonly machineCpuPct: number;
}

export interface RunOnceInput {
  readonly index: number;
  readonly outDir: string;
  readonly userDataDir: string;
  readonly size: WorkloadSize;
  readonly label: string;
  /** Environment for the app run: `PI_GUI_LAG_PROBE=1` plus the workload spec's settings. */
  readonly env: Readonly<Record<string, string>>;
}

export interface WorkloadOptions {
  /** Defaults to 3. */
  readonly runs?: number;
  readonly size: WorkloadSize;
  readonly force: boolean;
  readonly out?: string;
  readonly label: string;
  /** Absolute paths of pi extensions (files or folders) copied into each run's temporary agent folder. */
  readonly extensions?: readonly string[];
  readonly sampleLoad: () => Promise<MachineLoadSample>;
  /** Builds the app; runs only after the machine passed the load gate. */
  readonly build?: () => Promise<void>;
  /** Runs the workload once; writes the recording and `workload.json` into `outDir`. */
  readonly runOnce: (input: RunOnceInput) => Promise<void>;
}

export interface WorkloadResult {
  /** 0 on success, 2 when it refused to start, 1 otherwise. */
  readonly exitCode: 0 | 1 | 2;
  readonly outDir?: string;
  readonly message: string;
}

const busy = (sample: MachineLoadSample) => isBusy(sample.machineCpuPct);

function describeLoad(sample: MachineLoadSample): string {
  return `load average ${sample.load1} on ${sample.cores} cores, whole-machine CPU use ${Math.round(sample.machineCpuPct)}%`;
}

export async function runWorkload(options: WorkloadOptions): Promise<WorkloadResult> {
  const gate = await options.sampleLoad();
  if (busy(gate) && !options.force) {
    return {
      exitCode: 2,
      message: `The machine is busy: ${describeLoad(gate)}. Other programs use more than 50% of the CPU, so lag numbers would mostly measure them. Nothing was started. Use --force to run anyway (the report is then marked noisy).`,
    };
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outDir = resolve(
    options.out ??
      join(desktopDir, "lag-results", `${stamp}${options.label ? `-${options.label}` : ""}`),
  );
  if (existsSync(outDir) && readdirSync(outDir).length > 0) {
    return {
      exitCode: 1,
      message: `${outDir} is not empty. Results of an earlier run would be mixed into this one's medians; use a new --out folder.`,
    };
  }
  try {
    await options.build?.();
    await mkdir(outDir, { recursive: true });
    for (let index = 1; index <= (options.runs ?? DEFAULT_RUNS); index++) {
      const runDir = join(outDir, `run-${index}`);
      await mkdir(runDir, { recursive: true });
      const before = await options.sampleLoad();
      const userDataDir = await mkdtemp(join(os.tmpdir(), "pi-gui-lag-workload-"));
      for (const extension of options.extensions ?? []) {
        await cp(extension, join(userDataDir, "agent", "extensions", basename(extension)), {
          recursive: true,
        });
      }
      await options.runOnce({
        index,
        outDir: runDir,
        userDataDir,
        size: options.size,
        label: options.label,
        env: {
          PI_GUI_LAG_PROBE: "1",
          PI_GUI_LAG_WORKLOAD_SIZE: options.size,
          PI_GUI_LAG_WORKLOAD_OUT: runDir,
          PI_GUI_LAG_WORKLOAD_USER_DATA: userDataDir,
          PI_GUI_LAG_WORKLOAD_LABEL: options.label,
        },
      });
      const workloadPath = join(runDir, "workload.json");
      const workload = JSON.parse(await readFile(workloadPath, "utf8")) as WorkloadInfo;
      const loadSample = { ...before, otherCpuPct: before.machineCpuPct, busy: busy(before) };
      const extensions = (options.extensions ?? []).map((path) => basename(path));
      await writeFile(
        workloadPath,
        `${JSON.stringify({ ...workload, loadSample, extensions }, null, 2)}\n`,
      );
    }
    await writeFile(join(outDir, "report.md"), renderLagReport(await loadRuns([outDir])));
  } catch (error) {
    return { exitCode: 1, outDir, message: error instanceof Error ? error.message : String(error) };
  }
  return { exitCode: 0, outDir, message: `Report: ${join(outDir, "report.md")}` };
}

/** Measures the whole machine for 3 s; `PI_GUI_LAG_WORKLOAD_LOAD_SAMPLE` (JSON) replaces it in tests of the command. */
export async function sampleMachineLoad(): Promise<MachineLoadSample> {
  const override = process.env.PI_GUI_LAG_WORKLOAD_LOAD_SAMPLE;
  if (override) return JSON.parse(override) as MachineLoadSample;
  const totals = () =>
    os.cpus().reduce(
      (sum, { times }) => ({
        idle: sum.idle + times.idle,
        total: sum.total + times.user + times.nice + times.sys + times.idle + times.irq,
      }),
      { idle: 0, total: 0 },
    );
  const first = totals();
  await new Promise((resolveWait) => setTimeout(resolveWait, LOAD_SAMPLE_MS));
  const second = totals();
  const total = second.total - first.total;
  return {
    load1: os.loadavg()[0] ?? 0,
    cores: os.cpus().length,
    machineCpuPct: total > 0 ? (1 - (second.idle - first.idle) / total) * 100 : 0,
  };
}

/** Runs the workload spec once with Playwright; a failed run rejects. */
export function runWorkloadSpec(input: RunOnceInput): Promise<void> {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(
      "pnpm",
      [
        "--dir",
        resolve(desktopDir, "../.."),
        "exec",
        "playwright",
        "test",
        "-c",
        "apps/desktop/playwright.config.ts",
        "apps/desktop/tests/perf/lag-workload.spec.ts",
        "--output",
        join(input.outDir, "playwright"),
      ],
      {
        cwd: desktopDir,
        stdio: "inherit",
        env: {
          ...process.env,
          PI_APP_TEST_LANE: "core",
          PI_APP_REAL_AUTH: "0",
          PI_APP_TEST_MODE: "background",
          ...input.env,
        },
      },
    );
    child.on("error", rejectRun);
    child.on("exit", (code) =>
      code === 0 && existsSync(join(input.outDir, "workload.json"))
        ? resolveRun()
        : rejectRun(new Error(`Workload run ${input.index} failed (exit code ${code ?? "none"})`)),
    );
  });
}

/** Builds the app (`pnpm run build`) once; a failed build rejects. */
export function buildApp(): Promise<void> {
  return new Promise((resolveBuild, rejectBuild) => {
    const child = spawn("pnpm", ["run", "build"], { cwd: desktopDir, stdio: "inherit" });
    child.on("error", rejectBuild);
    child.on("exit", (code) =>
      code === 0
        ? resolveBuild()
        : rejectBuild(new Error(`Build failed (exit code ${code ?? "none"})`)),
    );
  });
}
