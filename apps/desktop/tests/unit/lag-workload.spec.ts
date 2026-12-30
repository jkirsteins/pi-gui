import { existsSync } from "node:fs";
import { appendFile, cp, mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import {
  runWorkload,
  type MachineLoadSample,
  type RunOnceInput,
  type WorkloadOptions,
} from "../../scripts/lag-probe/workload";

const fixtures = resolve(__dirname, "../fixtures/lag-probe/runs");
const calm: MachineLoadSample = { load1: 2, cores: 10, machineCpuPct: 20 };
const busyMachine: MachineLoadSample = { load1: 45, cores: 10, machineCpuPct: 90 };

async function newOut(): Promise<string> {
  return join(await mkdtemp(join(tmpdir(), "lag-workload-unit-")), "out");
}

/** Stands in for the app run: copies fixture run `fixture` into the run folder. */
const copyFixture =
  (fixture: (index: number) => number, calls: RunOnceInput[] = []): WorkloadOptions["runOnce"] =>
  async (input) => {
    calls.push(input);
    await cp(join(fixtures, `run-${fixture(input.index)}`), input.outDir, { recursive: true });
  };

const baseOptions = (out: string): Pick<WorkloadOptions, "size" | "label" | "out" | "force"> => ({
  size: "smoke",
  label: "unit",
  out,
  force: false,
});

test.describe("lag workload runner", () => {
  test("the default is three runs with medians", async () => {
    const out = await newOut();
    const calls: RunOnceInput[] = [];
    const result = await runWorkload({
      ...baseOptions(out),
      sampleLoad: async () => calm,
      runOnce: copyFixture((index) => index, calls),
    });
    expect(result.exitCode).toBe(0);
    expect(calls).toHaveLength(3);
    expect(new Set(calls.map((call) => call.userDataDir)).size).toBe(3);
    expect(calls.every((call) => call.env.PI_GUI_LAG_PROBE === "1")).toBe(true);
    const report = await readFile(join(out, "report.md"), "utf8");
    const median = report.split("\n").find((line) => line.startsWith("| Median of 3 runs |"));
    expect(median).toContain("| 600 |");
    expect((await readdir(out)).sort()).toEqual(["report.md", "run-1", "run-2", "run-3"]);
  });

  test("a forced run on a busy machine is marked noisy", async () => {
    const out = await newOut();
    const result = await runWorkload({
      ...baseOptions(out),
      force: true,
      runs: 2,
      sampleLoad: async () => busyMachine,
      runOnce: copyFixture(() => 1),
    });
    expect(result.exitCode).toBe(0);
    const report = await readFile(join(out, "report.md"), "utf8");
    expect(report).toContain("Noisy: the machine was busy");
    const runsTable = report.slice(report.indexOf("## Runs"), report.indexOf("## Extensions"));
    const rows = runsTable.split("\n").filter((line) => /^\| run-\d /.test(line));
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.includes("| noisy |"))).toBe(true);
  });

  test("a run that gets busy midway is marked noisy", async () => {
    const out = await newOut();
    const result = await runWorkload({
      ...baseOptions(out),
      runs: 2,
      sampleLoad: async () => calm,
      runOnce: async (input) => {
        await copyFixture(() => input.index)(input);
        if (input.index !== 2) return;
        const recording = (await readdir(input.outDir)).find((name) => name.endsWith(".jsonl"));
        const busyLoad = {
          type: "load",
          at: 1_700_002_000_000,
          load1: 40,
          cores: 10,
          machineCpuPct: 90,
          appCpuPct: 5,
          otherCpuPct: 85,
          busy: true,
        };
        await appendFile(join(input.outDir, recording ?? ""), `${JSON.stringify(busyLoad)}\n`);
      },
    });
    expect(result.exitCode).toBe(0);
    const report = await readFile(join(out, "report.md"), "utf8");
    expect(report).toContain("Noisy: the machine was busy");
    expect(report).toMatch(/^\| run-1 \| calm \|/m);
    expect(report).toMatch(/^\| run-2 \| noisy \|/m);
  });

  test("a busy machine is refused unless forced", async () => {
    const out = await newOut();
    let launched = false;
    let built = false;
    const result = await runWorkload({
      ...baseOptions(out),
      runs: 3,
      sampleLoad: async () => busyMachine,
      build: async () => {
        built = true;
      },
      runOnce: async () => {
        launched = true;
      },
    });
    expect(built).toBe(false);
    expect(result.exitCode).toBe(2);
    expect(result.message).toContain("machine is busy");
    expect(result.message).toContain("90%");
    expect(result.message).toContain("--force");
    expect(launched).toBe(false);
    expect(existsSync(out)).toBe(false);
  });

  test("an output folder with earlier results is refused so medians are never stale", async () => {
    const out = await newOut();
    const options = {
      ...baseOptions(out),
      sampleLoad: async () => calm,
      runOnce: copyFixture((index) => index),
    };
    expect((await runWorkload({ ...options, runs: 3 })).exitCode).toBe(0);
    const again = await runWorkload({ ...options, runs: 1 });
    expect(again.exitCode).toBe(1);
    expect(again.message).toContain("not empty");
    expect(await readFile(join(out, "report.md"), "utf8")).toContain("Median of 3 runs");
  });

  test("extensions are copied into each run's agent folder and listed", async () => {
    const sources = await mkdtemp(join(tmpdir(), "lag-workload-ext-"));
    await writeFile(join(sources, "slow.ts"), "export default function slow() {}\n");
    await mkdir(join(sources, "heavy"));
    await writeFile(join(sources, "heavy", "index.ts"), "export default function heavy() {}\n");
    const seen: { slow: string; heavy: string; listing: string[] }[] = [];
    const options = (out: string, extensions?: readonly string[]): WorkloadOptions => ({
      ...baseOptions(out),
      runs: 2,
      ...(extensions ? { extensions } : {}),
      sampleLoad: async () => calm,
      runOnce: async (input) => {
        const dir = join(input.userDataDir, "agent", "extensions");
        seen.push({
          slow: await readFile(join(dir, "slow.ts"), "utf8").catch(() => ""),
          heavy: await readFile(join(dir, "heavy", "index.ts"), "utf8").catch(() => ""),
          listing: await readdir(dir).catch(() => []),
        });
        await copyFixture((index) => index)(input);
      },
    });
    const out = await newOut();
    const result = await runWorkload(
      options(out, [join(sources, "slow.ts"), join(sources, "heavy")]),
    );
    expect(result.exitCode).toBe(0);
    expect(seen).toHaveLength(2);
    for (const entry of seen) {
      expect(entry.slow).toBe("export default function slow() {}\n");
      expect(entry.heavy).toBe("export default function heavy() {}\n");
    }
    for (const run of ["run-1", "run-2"]) {
      const workload = JSON.parse(await readFile(join(out, run, "workload.json"), "utf8")) as {
        extensions: unknown;
      };
      expect(workload.extensions).toEqual(["slow.ts", "heavy"]);
    }
    const plainOut = await newOut();
    expect((await runWorkload(options(plainOut))).exitCode).toBe(0);
    expect(seen.slice(2).every((entry) => entry.listing.length === 0)).toBe(true);
    for (const run of ["run-1", "run-2"]) {
      const workload = JSON.parse(await readFile(join(plainOut, run, "workload.json"), "utf8")) as {
        extensions: unknown;
      };
      expect(workload.extensions, run).toEqual([]);
    }
  });

  test("the workload uses no main-process test hooks", async () => {
    const source = await readFile(resolve(__dirname, "../perf/lag-workload.spec.ts"), "utf8");
    for (const hook of [
      "__PI_APP_TEST_HOOKS",
      "emitTestSessionEvent",
      "emitTestSessionEvents",
      "seedTranscriptMessages",
      "streamAssistantDeltas",
      "runOrchestrationRuntimeTool",
      "installIpcInvokeControl",
    ]) {
      expect(source, hook).not.toContain(hook);
    }
    const evaluations = [...source.matchAll(/electronApp\s*\.evaluate\(([\s\S]*?)\);/g)];
    expect(evaluations).toHaveLength(1);
    expect(evaluations[0]?.[1]).toContain('powerSaveBlocker.start("prevent-app-suspension")');
  });
});
