import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { LagRecord, LagSummaryRecord } from "../../electron/diagnostics/lag-probe-format";
import { renderLagReport, type ReportRun } from "../../electron/diagnostics/lag-report";
import { loadRuns } from "../../scripts/lag-probe/load-runs";

const fixtures = resolve(__dirname, "../fixtures/lag-probe");
const desktopDir = resolve(__dirname, "../..");
const jiti = resolve(desktopDir, "../../node_modules/.bin/jiti");

const report = async (...inputs: string[]) => renderLagReport(await loadRuns(inputs));

function reportCli(...args: string[]) {
  return spawnSync(jiti, ["scripts/lag-probe/report-cli.ts", ...args], {
    cwd: desktopDir,
    encoding: "utf8",
  });
}

const startRecord = JSON.parse(
  readFileSync(join(fixtures, "session.jsonl"), "utf8").split("\n")[0] ?? "",
) as LagRecord;

function gcRun(
  name: string,
  gcs: ReadonlyArray<{ count: number; total: number; max: number }>,
): ReportRun {
  const summaries: LagSummaryRecord[] = gcs.map((gc, index) => ({
    type: "summary",
    at: startRecord.at + 1000 * (index + 1),
    process: "main",
    intervalMs: 1000,
    sections: {},
    loopDelay: { p50: 1, p99: 2, max: 3 },
    probeMs: 0,
    sectionCalls: 0,
    gc,
  }));
  return { name, records: [startRecord, ...summaries], workload: { phases: [] } } as ReportRun;
}

function interactionRun(
  name: string,
  interactions: ReadonlyArray<{ name: string; duration: number }>,
): ReportRun {
  const records = interactions.map((interaction, index) => ({
    type: "interaction",
    at: startRecord.at + 100 * (index + 1),
    windowId: 1,
    name: interaction.name,
    target: "composer",
    duration: interaction.duration,
    inputDelay: 10,
    processing: 50,
  })) as LagRecord[];
  return { name, records: [startRecord, ...records], workload: { phases: [] } } as ReportRun;
}

test.describe("lag report", () => {
  test("the report counts slow key presses and slow hovers per run", async () => {
    const runA = interactionRun("run-a", [
      { name: "keydown", duration: 120 },
      { name: "keydown", duration: 200 },
      { name: "keydown", duration: 400 },
      { name: "pointerover", duration: 150 },
      { name: "pointerover", duration: 300 },
      { name: "keyup", duration: 500 },
      { name: "mouseover", duration: 500 },
    ]);
    const runB = interactionRun("run-b", [{ name: "keydown", duration: 110 }]);
    const runC = interactionRun("run-c", [{ name: "pointerover", duration: 130 }]);
    const multi = await renderLagReport([runA, runB, runC]);
    expect(multi).toContain("## Typing and hover");
    expect(multi).toContain(
      "| Run | Slow key presses | Key median ms | Slow hovers | Hover median ms |",
    );
    expect(multi).toContain("| run-a | 3 | 200 | 2 | 225 |");
    expect(multi).toContain("| run-b | 1 | 110 | 0 | - |");
    expect(multi).toContain("| run-c | 0 | - | 1 | 130 |");
    const single = await renderLagReport([runA]);
    expect(single).toContain("## Typing and hover");
    expect(single).toContain("| run-a | 3 | 200 | 2 | 225 |");
  });

  test("the report shows garbage collection in main", async () => {
    const single = await renderLagReport([
      {
        ...gcRun("one.jsonl", [
          { count: 3, total: 12, max: 6 },
          { count: 2, total: 8, max: 9 },
        ]),
        workload: undefined,
      },
    ]);
    expect(single.split("\n")).toContain(
      "Garbage collection in main: 5 pauses, 20 ms in total, longest 9 ms",
    );
    const several = await renderLagReport([
      gcRun("a.jsonl", [{ count: 5, total: 20, max: 9 }]),
      gcRun("b.jsonl", [{ count: 7, total: 30, max: 4 }]),
      gcRun("c.jsonl", [{ count: 9, total: 40, max: 6 }]),
    ]);
    expect(several.split("\n")).toContain(
      "Garbage collection in main (median of runs): 7 pauses, 30 ms in total, longest 6 ms",
    );
    const plain = await report(join(fixtures, "session.jsonl"));
    expect(plain.split("\n").some((line) => line.startsWith("Garbage collection in main"))).toBe(
      false,
    );
  });

  test("the report states the overhead and flags it over budget", async () => {
    expect(await report(join(fixtures, "over-budget.jsonl"))).toContain(
      "Probe overhead: main 1.8%, renderer 0.1% (budget 1%) - OVER BUDGET\n",
    );
    const calm = await report(join(fixtures, "session.jsonl"));
    expect(calm).toContain("Probe overhead: main 0.2%, renderer 0.1% (budget 1%)\n");
    expect(calm).not.toContain("OVER BUDGET");
  });

  test("the report lists startup milestones and the blocks before the window was shown", async () => {
    const output = await report(join(fixtures, "startup.jsonl"));
    const heading = output.indexOf("\n## Startup\n");
    expect(heading, "a level-two Startup heading").toBeGreaterThanOrEqual(0);
    const from = heading + 1;
    const rest = output.slice(from + 1);
    const next = rest.indexOf("\n## ");
    const startup = (next < 0 ? output.slice(from) : output.slice(from, from + 1 + next)).trim();
    expect(startup).toBe(
      [
        "## Startup",
        "",
        "| Milestone | ms from process start |",
        "| --- | --- |",
        "| App ready | 3500 |",
        "| Store ready | 4200 |",
        "| Window created | 4300 |",
        "| Window shown | 4800 |",
        "| First renderer paint | 4900 |",
        "| First state in renderer | 5000 |",
        "| First transcript in renderer | - |",
        "",
        "### Blocks before the window was shown",
        "",
        "| Process | Start ms | Delay ms | Sections |",
        "| --- | --- | --- | --- |",
        "| main | 4100 | 300 | startup.store 250, (untagged) 50 |",
        "| renderer | 4630 | 220 | render:app 200, (untagged) 20 |",
      ].join("\n"),
    );
    const recording = output.indexOf("\n## Recording\n");
    const machineLoad = output.indexOf("\n## Machine load\n");
    expect(recording).toBeGreaterThanOrEqual(0);
    expect(from).toBeGreaterThan(recording);
    expect(machineLoad).toBeGreaterThan(from);
    expect(await report(join(fixtures, "session.jsonl"))).not.toContain("## Startup");
  });

  test("one recording is summarized", async () => {
    const output = await report(join(fixtures, "session.jsonl"));
    expect(output).toBe(readFileSync(join(fixtures, "session.expected.md"), "utf8"));
    const main = output.slice(output.indexOf("## Main process"), output.indexOf("## Renderer"));
    const order = ["state.push", "(untagged)", "driver:createSession"].map((name) =>
      main.indexOf(`| ${name} |`),
    );
    expect(order.every((index) => index > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const renderer = output.slice(output.indexOf("## Renderer"));
    expect(renderer.indexOf("| render:timeline |")).toBeLessThan(
      renderer.indexOf("| (untagged) |"),
    );
    expect(output).toContain("Machine calm:");
    expect(output).toContain("Machine busy:");
  });

  test("the report lists each run's extensions", async () => {
    const [first, second] = await loadRuns([join(fixtures, "runs")]);
    const output = renderLagReport([
      {
        ...first,
        name: "run-1",
        workload: { phases: [], extensions: ["block-on-new-thread.ts", "heavy"] },
      },
      { ...second, name: "run-2", workload: { phases: [], extensions: [] } },
    ]);
    const runs = output.indexOf("\n## Runs\n");
    const extensions = output.indexOf("\n## Extensions\n");
    const medianRow = output.indexOf("\n| Median of 2 runs |");
    expect(runs).toBeGreaterThan(-1);
    expect(medianRow).toBeGreaterThan(runs);
    expect(extensions).toBeGreaterThan(medianRow);
    const body = output.slice(extensions + "\n## Extensions\n".length);
    const section = body.slice(0, body.search(/\n#+ /)).trim();
    expect(section.split("\n")).toEqual([
      "- run-1: block-on-new-thread.ts, heavy",
      "- run-2: none",
    ]);
  });

  test("several runs get per-run rows and medians", async () => {
    const output = await report(join(fixtures, "runs"));
    const row = (label: string) =>
      output.split("\n").find((line) => line.startsWith(`| ${label} |`)) ?? "";
    expect(row("run-1")).toContain("| 400 |");
    expect(row("run-2")).toContain("| 900 |");
    expect(row("run-3")).toContain("| 600 |");
    expect(row("Median of 3 runs")).toContain("| 600 |");
    for (const phase of [
      "startup",
      "open-long-threads",
      "parallel-streaming",
      "switch-while-streaming",
      "lifecycle-task",
      "typing",
    ]) {
      expect(output).toContain(`| ${phase} |`);
    }
  });

  test("an even number of runs reports the mean of the two middle values", async () => {
    const output = await report(join(fixtures, "runs", "run-1"), join(fixtures, "runs", "run-2"));
    const row = output.split("\n").find((line) => line.startsWith("| Median of 2 runs |")) ?? "";
    expect(row).toContain("| 650 |");
  });

  test("a multi-run report keeps the detail of a single recording", async () => {
    const output = await report(join(fixtures, "runs"));
    for (const heading of [
      "Blocks by machine state",
      "Machine load",
      "Event-loop delay in main",
      "Busiest sections",
      "Slow frames",
      "Slow interactions",
    ]) {
      expect(output, heading).toContain(heading);
    }
    expect(await report(join(fixtures, "runs", "run-1"))).toContain("Machine load");
  });

  test("a multi-run report carries every column of the single-run tables", async () => {
    const session = join(fixtures, "session.jsonl");
    const headers = (text: string) =>
      text
        .split("\n")
        .filter(
          (line, index, lines) => line.startsWith("| ") && lines[index + 1]?.startsWith("| ---"),
        );
    const single = headers(await report(session));
    const multi = headers(await report(session, session));
    expect(single.length).toBeGreaterThan(0);
    for (const header of single) expect(multi, header).toContain(header);
  });

  test("the report command writes a file, finds the latest recording and rejects bad input", () => {
    const directory = mkdtempSync(join(tmpdir(), "lag-report-"));
    try {
      const out = join(directory, "report.md");
      const written = reportCli(join(fixtures, "session.jsonl"), "--out", out);
      expect(written.status).toBe(0);
      expect(readFileSync(out, "utf8").startsWith("# pi-gui lag report")).toBe(true);

      const recordings = join(directory, "recordings");
      const older = "2026-01-01T00-00-00-100.jsonl";
      const newer = "2026-01-02T00-00-00-200.jsonl";
      rmSync(recordings, { recursive: true, force: true });
      mkdirSync(recordings);
      copyFileSync(join(fixtures, "session.jsonl"), join(recordings, older));
      copyFileSync(join(fixtures, "session.jsonl"), join(recordings, newer));
      const latest = reportCli("--latest", "--dir", recordings);
      expect(latest.status).toBe(0);
      expect(latest.stdout).toContain(newer);
      expect(latest.stdout).not.toContain(older);

      const missing = join(directory, "does-not-exist.jsonl");
      const bad = reportCli(missing);
      expect(bad.status).not.toBe(0);
      expect(bad.stderr).toContain(missing);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
