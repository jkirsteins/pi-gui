import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { BacklogTaskSummary } from "../../contracts/backlog";
import { themePresets, themeTokensFor } from "../../contracts/theme";
import {
  NO_FILTERS,
  activeFilters,
  applyFilters,
  filterOptions,
  subtaskProgress,
  typeChoiceLabels,
  filterTasks,
  groupTasks,
  isBlocked,
  threadsByTaskId,
  boardColumns,
  sortTasks,
} from "../../src/features/backlog/backlog-view-model";

const STATUSES = ["To Do", "In Progress", "Done"];

function task(id: string, patch: Partial<BacklogTaskSummary> = {}): BacklogTaskSummary {
  return {
    id,
    title: `Title ${id}`,
    status: "To Do",
    labels: [],
    dependencies: [],
    acceptanceCriteriaCompleted: 0,
    acceptanceCriteriaCount: 0,
    isReady: true,
    ...patch,
  };
}

const ids = (tasks: readonly BacklogTaskSummary[]) => tasks.map((entry) => entry.id);

test("groups by configured status order and sorts by ordinal", () => {
  const tasks = [
    task("TASK-1", { status: "Done", ordinal: 1000 }),
    task("TASK-2", { status: "To Do", ordinal: 3000 }),
    task("TASK-3", { status: "To Do" }),
    task("TASK-4", { status: "In Progress", ordinal: 1000 }),
    task("TASK-5", { status: "To Do", ordinal: 1000 }),
  ];
  const groups = groupTasks(tasks, "status", STATUSES, "manual");
  expect(groups.map((group) => group.label)).toEqual(["To Do", "In Progress", "Done"]);
  expect(ids(groups[0]!.tasks)).toEqual(["TASK-5", "TASK-2", "TASK-3"]);

  const unknown = groupTasks(
    [task("TASK-1", { status: "Review" }), task("TASK-2", { status: "Blocked" }), task("TASK-3")],
    "status",
    STATUSES,
    "manual",
  );
  expect(unknown.map((group) => group.label)).toEqual(["To Do", "Review", "Blocked"]);
});

test("sorts by every sort option", () => {
  const tasks = [
    task("TASK-10", {
      ordinal: 10,
      priority: "low",
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-03-01T00:00:00Z",
    }),
    task("TASK-2", {
      ordinal: 30,
      priority: "high",
      createdAt: "2026-02-01T00:00:00Z",
    }),
    task("TASK-3", {
      ordinal: 20,
      priority: "high",
      createdAt: "2026-03-01T00:00:00Z",
      updatedAt: "2026-01-15T00:00:00Z",
    }),
    task("TASK-4", { createdAt: "2026-04-01T00:00:00Z" }),
    task("TASK-5", { priority: "medium" }),
  ];
  expect(ids(sortTasks(tasks, "manual"))).toEqual([
    "TASK-10",
    "TASK-3",
    "TASK-2",
    "TASK-4",
    "TASK-5",
  ]);
  expect(ids(sortTasks(tasks, "priority"))).toEqual([
    "TASK-3",
    "TASK-2",
    "TASK-5",
    "TASK-10",
    "TASK-4",
  ]);
  expect(ids(sortTasks(tasks, "updated"))).toEqual([
    "TASK-4",
    "TASK-10",
    "TASK-2",
    "TASK-3",
    "TASK-5",
  ]);
  expect(ids(sortTasks(tasks, "newest"))).toEqual([
    "TASK-4",
    "TASK-3",
    "TASK-2",
    "TASK-10",
    "TASK-5",
  ]);
  expect(ids(sortTasks(tasks, "id"))).toEqual(["TASK-2", "TASK-3", "TASK-4", "TASK-5", "TASK-10"]);
});

test("groups by priority milestone and none", () => {
  const tasks = [
    task("TASK-1", { priority: "low", milestone: "m-1" }),
    task("TASK-2", { priority: "high" }),
    task("TASK-3", { milestone: "m-0" }),
    task("TASK-4", { priority: "medium", milestone: "m-1" }),
    task("TASK-5", { priority: "high", milestone: "m-0" }),
  ];
  const byPriority = groupTasks(tasks, "priority", STATUSES, "manual");
  expect(byPriority.map((group) => group.label)).toEqual(["High", "Medium", "Low", "No priority"]);
  expect(byPriority.map((group) => ids(group.tasks))).toEqual([
    ["TASK-2", "TASK-5"],
    ["TASK-4"],
    ["TASK-1"],
    ["TASK-3"],
  ]);
  const byMilestone = groupTasks(tasks, "milestone", STATUSES, "manual");
  expect(byMilestone.map((group) => group.label)).toEqual(["m-1", "m-0", "No milestone"]);
  expect(ids(byMilestone[2]!.tasks)).toEqual(["TASK-2"]);
  const none = groupTasks(tasks, "none", STATUSES, "manual");
  expect(none).toHaveLength(1);
  expect(ids(none[0]!.tasks)).toEqual(["TASK-1", "TASK-2", "TASK-3", "TASK-4", "TASK-5"]);
});

test("filters combine with or inside a group and and across groups", () => {
  const all = [
    task("TASK-1", { type: "feature", priority: "medium", isReady: true }),
    task("TASK-2", {
      type: "bug",
      priority: "high",
      labels: ["ui"],
      milestone: "m-1",
      dependencies: ["TASK-1"],
      parentTaskId: "TASK-1",
      isReady: false,
    }),
    task("TASK-3", {
      type: "bug",
      priority: "low",
      labels: ["docs"],
      status: "Done",
      isReady: false,
    }),
    task("TASK-4", { isReady: false }),
  ];
  const run = (patch: Partial<typeof NO_FILTERS>, list = all) =>
    ids(applyFilters(list, { ...NO_FILTERS, ...patch }, all, STATUSES));
  expect(run({})).toEqual(["TASK-1", "TASK-2", "TASK-3", "TASK-4"]);
  expect(run({ epics: true })).toEqual(["TASK-1"]);
  expect(run({ epics: true }, [all[0]!, all[2]!, all[3]!])).toEqual(["TASK-1"]);
  expect(run({ epics: true, types: ["bug"] })).toEqual(["TASK-1", "TASK-2", "TASK-3"]);
  expect(run({ types: ["bug"], priorities: ["high"] })).toEqual(["TASK-2"]);
  expect(run({ priorities: ["high", "low"] })).toEqual(["TASK-2", "TASK-3"]);
  expect(run({ labels: ["ui", "docs"] })).toEqual(["TASK-2", "TASK-3"]);
  expect(run({ milestones: ["m-1"] })).toEqual(["TASK-2"]);
  expect(run({ readiness: ["ready"] })).toEqual(["TASK-1"]);
  expect(run({ readiness: ["blocked"] })).toEqual(["TASK-2"]);
  expect(run({ readiness: ["ready", "blocked"] })).toEqual(["TASK-1", "TASK-2"]);
});

test("filter choices come from the loaded tasks and stale choices are ignored", () => {
  const tasks = [
    task("TASK-1", { type: "feature", priority: "low", labels: ["ui"], milestone: "m-2" }),
    task("TASK-2", { type: "bug", priority: "high", labels: ["docs", "ui"], milestone: "m-1" }),
    task("TASK-3", { priority: "medium" }),
  ];
  const options = filterOptions(tasks);
  expect(options.types).toEqual(["bug", "feature"]);
  expect(options.priorities).toEqual(["high", "medium", "low"]);
  expect(options.labels).toEqual(["docs", "ui"]);
  expect(options.milestones).toEqual(["m-1", "m-2"]);
  const active = activeFilters(
    {
      epics: true,
      types: ["spike"],
      priorities: [],
      labels: ["ui", "gone"],
      milestones: ["m-9"],
      readiness: ["blocked"],
    },
    options,
  );
  expect(active).toEqual({
    epics: true,
    types: [],
    priorities: [],
    labels: ["ui"],
    milestones: [],
    readiness: ["blocked"],
  });
});

test("epic progress counts done subtasks", () => {
  const tasks = [
    task("TASK-1"),
    task("TASK-1.1", { parentTaskId: "TASK-1" }),
    task("TASK-1.2", { parentTaskId: "TASK-1", status: "Done" }),
    task("TASK-1.3", { parentTaskId: "task-1", status: "In Progress" }),
    task("TASK-2"),
  ];
  expect(subtaskProgress(tasks[0]!, tasks, STATUSES)).toEqual({ done: 1, total: 3 });
  expect(subtaskProgress(tasks[4]!, tasks, STATUSES)).toBeUndefined();
});

test("groups by type and by epic", () => {
  const all = [
    task("TASK-10", { type: "feature" }),
    task("TASK-11", { type: "bug", parentTaskId: "TASK-10" }),
    task("TASK-12", { parentTaskId: "TASK-10" }),
    task("TASK-13", { parentTaskId: "TASK-12" }),
    task("TASK-2", { type: "bug" }),
    task("TASK-3", { parentTaskId: "TASK-2" }),
    task("TASK-5", { parentTaskId: "TASK-99" }),
    task("TASK-7"),
  ];
  const shown = all.filter((entry) => entry.id !== "TASK-3");
  const byType = groupTasks(shown, "type", STATUSES, "id", all);
  expect(byType.map((group) => group.label)).toEqual(["Bug", "Feature", "No type"]);
  expect(byType.map((group) => ids(group.tasks))).toEqual([
    ["TASK-2", "TASK-11"],
    ["TASK-10"],
    ["TASK-5", "TASK-7", "TASK-12", "TASK-13"],
  ]);
  const byEpic = groupTasks(shown, "epic", STATUSES, "id", all);
  expect(byEpic.map((group) => group.label)).toEqual([
    "TASK-2: Title TASK-2",
    "TASK-10: Title TASK-10",
    "TASK-12: Title TASK-12",
    "TASK-99",
    "No epic",
  ]);
  expect(byEpic.map((group) => ids(group.tasks))).toEqual([
    ["TASK-2"],
    ["TASK-10", "TASK-11", "TASK-12"],
    ["TASK-13"],
    ["TASK-5"],
    ["TASK-7"],
  ]);
});

test("a custom type named no type gets its own group", () => {
  const tasks = [
    task("TASK-1", { type: "no type" }),
    task("TASK-2"),
    task("TASK-3", { type: "bug" }),
  ];
  const groups = groupTasks(tasks, "type", STATUSES, "id");
  expect(groups.map((group) => group.label)).toEqual(["Bug", "No type", "No type"]);
  expect(groups.map((group) => ids(group.tasks))).toEqual([["TASK-3"], ["TASK-1"], ["TASK-2"]]);
  expect(new Set(groups.map((group) => group.key)).size).toBe(3);
});

test("type filter labels never collide with each other or with epic", () => {
  expect(typeChoiceLabels(["bug", "Bug", "epic", "epic (type)", "feature"])).toEqual([
    "Bug",
    "Bug (type)",
    "Epic (type)",
    "Epic (type) (type)",
    "Feature",
  ]);
  expect(typeChoiceLabels(["bug", "feature"])).toEqual(["Bug", "Feature"]);
});

test("search matches id title and label", () => {
  const tasks = [
    task("TASK-1", { title: "Polish the Sidebar", labels: ["ui"] }),
    task("TASK-2", { title: "Write docs", labels: ["Docs", "a11y"] }),
    task("TASK-12", { title: "Other" }),
  ];
  expect(ids(filterTasks(tasks, "task-2"))).toEqual(["TASK-2"]);
  expect(ids(filterTasks(tasks, "SIDEBAR"))).toEqual(["TASK-1"]);
  expect(ids(filterTasks(tasks, "a11y"))).toEqual(["TASK-2"]);
  expect(ids(filterTasks(tasks, "docs"))).toEqual(["TASK-2"]);
  expect(ids(filterTasks(tasks, "  "))).toEqual(["TASK-1", "TASK-2", "TASK-12"]);
  expect(filterTasks(tasks, "zzz")).toEqual([]);
});

test("a dependency that is not done blocks a task", () => {
  const tasks = [
    task("TASK-1", { status: "To Do" }),
    task("TASK-2", { dependencies: ["TASK-1"] }),
    task("TASK-3", { status: "Done" }),
    task("TASK-4", { dependencies: ["TASK-3"] }),
    task("TASK-5", { dependencies: ["TASK-404"] }),
  ];
  const blocked = (id: string) =>
    isBlocked(
      tasks.find((entry) => entry.id === id)!,
      tasks,
      STATUSES,
    );
  expect([blocked("TASK-1"), blocked("TASK-2"), blocked("TASK-4"), blocked("TASK-5")]).toEqual([
    false,
    true,
    false,
    false,
  ]);
});

test("linked threads are matched by the id in the title", () => {
  const threads = [
    { id: "a", title: "[Build] TASK-7: A", lastActiveAt: "2026-01-01T00:00:00Z" },
    { id: "b", title: "Implementer: TASK-7: A", lastActiveAt: "2026-01-02T00:00:00Z" },
    { id: "c", title: "[Review] TASK-77: B", lastActiveAt: "2026-01-03T00:00:00Z" },
    { id: "d", title: "Fix TASK-7 later", lastActiveAt: "2026-01-04T00:00:00Z" },
  ];
  const byTask = threadsByTaskId(threads);
  // Newest first, as the detail panel lists them and "Open thread" picks the first.
  expect(byTask.get("task-7")?.map((thread) => thread.id)).toEqual(["b", "a"]);
  expect(byTask.get("task-77")?.map((thread) => thread.id)).toEqual(["c"]);
  expect([...byTask.keys()].sort()).toEqual(["task-7", "task-77"]);
});

test("board keeps one column per configured status when no task matches", () => {
  expect(boardColumns([], STATUSES, "manual", false).map((column) => column.label)).toEqual([
    "To Do",
    "In Progress",
  ]);
  expect(boardColumns([], STATUSES, "manual", true).map((column) => column.label)).toEqual(
    STATUSES,
  );
});

test("backlog styles use only defined theme variables", async () => {
  const stylesDir = join(__dirname, "../../src/styles");
  const files = (await readdir(stylesDir)).filter((name) => name.endsWith(".css"));
  const declared = new Set<string>();
  for (const file of files) {
    const source = await readFile(join(stylesDir, file), "utf8");
    for (const match of source.matchAll(/(--[\w-]+)\s*:/g)) declared.add(match[1]!);
  }
  const everyVariant = themePresets.flatMap((preset) =>
    (["light", "dark"] as const).map((variant) => Object.keys(themeTokensFor(preset.id, variant))),
  );
  const backlogCss = await readFile(join(stylesDir, "backlog.css"), "utf8");
  const used = [...backlogCss.matchAll(/var\(\s*(--[\w-]+)/g)].map((match) => match[1]!);
  expect(used.length).toBeGreaterThan(0);
  const undefinedNames = [
    ...new Set(
      used.filter(
        (name) => !everyVariant.every((names) => names.includes(name)) && !declared.has(name),
      ),
    ),
  ];
  expect(undefinedNames, "undefined CSS variables in backlog.css").toEqual([]);
});
