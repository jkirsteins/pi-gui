import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  formatSpan,
  recordedStages,
  stageDurations,
  taskReportText,
  type TaskReport,
} from "../../contracts/task-report";
import { TaskReportStore } from "../../electron/platform/worktrees/task-reports";
import { WorktreeTracker } from "../../electron/platform/worktrees/worktree-tracking";

const MIN = 60_000;
const at = (minutes: number) => new Date(Date.UTC(2027, 0, 1, 10) + minutes * MIN).toISOString();

const report: TaskReport = {
  workspaceId: "/d/worktrees/game/teal",
  sessionId: "lead",
  title: "[Done] TASK-22: Teal icon",
  project: "game",
  startedAt: at(0),
  closedAt: at(708),
  stages: [
    { stage: "discuss", ms: 90 * MIN },
    { stage: "build", ms: 215 * MIN },
  ],
  models: ["claude-opus-5-6", "claude-sonnet-5-6"],
  threads: 4,
  bytes: 38_200_000_000,
  cleanup: "Deleted three simulators.",
};

test("a stage lasts until the next one starts, the last until the task closes", () => {
  const log = [
    { stage: "discuss", at: at(0) },
    { stage: "design", at: at(90) },
    { stage: "build", at: at(163) },
  ];
  expect(stageDurations(log, at(378))).toEqual([
    { stage: "discuss", ms: 90 * MIN },
    { stage: "design", ms: 73 * MIN },
    { stage: "build", ms: 215 * MIN },
  ]);
  expect(stageDurations([], at(10))).toEqual([]);
});

test("a stage entered twice counts once, with both times, in the order first entered", () => {
  const log = [
    { stage: "build", at: at(0) },
    { stage: "review", at: at(60) },
    { stage: "build", at: at(70) },
    { stage: "review", at: at(100) },
  ];
  expect(stageDurations(log, at(105))).toEqual([
    { stage: "build", ms: 90 * MIN },
    { stage: "review", ms: 15 * MIN },
  ]);
});

test("stage times are given only when the record starts with the task", () => {
  const log = [
    { stage: "discuss", at: at(5) },
    { stage: "build", at: at(60) },
  ];
  expect(recordedStages(log, at(0), at(90))).toEqual([
    { stage: "discuss", ms: 55 * MIN },
    { stage: "build", ms: 30 * MIN },
  ]);
  // The app first saw this task two hours in.
  expect(recordedStages([{ stage: "build", at: at(120) }], at(0), at(180))).toEqual([]);
  expect(recordedStages([], at(0), at(180))).toEqual([]);
});

test("a span is written in the two largest units", () => {
  expect(formatSpan(20_000)).toBe("under 1 min");
  expect(formatSpan(47 * MIN)).toBe("47 min");
  expect(formatSpan(120 * MIN)).toBe("2 h");
  expect(formatSpan(708 * MIN)).toBe("11 h 48 min");
  expect(formatSpan((51 * 60 + 20) * MIN)).toBe("2 d 3 h");
});

test("the closing note gives the time, the stages, the models and the space freed", () => {
  expect(taskReportText(report)).toBe(
    [
      "Task closed after 11 h 48 min.",
      "- Time per stage, by the clock and with waiting: discuss 1 h 30 min, build 3 h 35 min",
      "- Models: claude-opus-5-6, claude-sonnet-5-6, in 4 threads",
      "- Disk space freed: 38 GB",
    ].join("\n"),
  );
});

test("the closing note leaves out what is not known", () => {
  const { bytes: _bytes, ...rest } = report;
  expect(taskReportText({ ...rest, stages: [], models: [], threads: 1 })).toBe(
    ["Task closed after 11 h 48 min.", "- Disk space freed: not measured"].join("\n"),
  );
  expect(taskReportText({ ...report, models: ["m"], threads: 1 })).toContain(
    "- Models: m, in 1 thread",
  );
});

test("the tracker records a task's stage when it changes, and keeps it over a restart", async () => {
  const dir = mkdtempSync(join(tmpdir(), "task-report-"));
  const make = () =>
    new WorktreeTracker(
      dir,
      async () => undefined,
      () => undefined,
    );
  const tracker = make();
  const owner = { workspaceId: "ws", sessionId: "lead" };
  const path = join(dir, "worktree");
  await tracker.record({ path, branchName: "pi/x", projectPath: join(dir, "project"), owner });
  const stagesOf = (from: WorktreeTracker) =>
    from
      .live()
      .find((entry) => entry.path === path)
      ?.stages?.map((entry) => entry.stage);

  await tracker.noteStage(path, "discuss");
  await tracker.noteStage(path, "discuss");
  await tracker.noteStage(path, "build");
  await tracker.noteStage(join(dir, "unknown"), "build");
  expect(stagesOf(tracker)).toEqual(["discuss", "build"]);

  const again = make();
  await again.load();
  expect(stagesOf(again)).toEqual(["discuss", "build"]);
  expect(Date.parse(again.live()[0]!.stages![1]!.at)).toBeGreaterThan(0);
});

test("reports are saved one after the other and read again at the next start", async () => {
  const dir = mkdtempSync(join(tmpdir(), "task-report-"));
  const store = new TaskReportStore(dir);
  await store.load();
  expect(store.list()).toEqual([]);
  await store.add(report);
  await store.add({ ...report, sessionId: "other" });
  const saved = JSON.parse(readFileSync(join(dir, "task-reports.json"), "utf8")) as {
    reports: unknown[];
  };
  expect(saved.reports).toHaveLength(2);

  const again = new TaskReportStore(dir);
  await again.load();
  expect(again.list().map((entry) => entry.sessionId)).toEqual(["lead", "other"]);
  expect(again.list()[0]).toEqual(report);
});
