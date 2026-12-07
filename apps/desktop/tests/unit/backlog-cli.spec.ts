import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  BacklogCliError,
  parseStatuses,
  parseTaskList,
  parseTaskView,
} from "../../electron/platform/backlog/backlog-cli";
import { BacklogOwner } from "../../electron/platform/backlog/backlog-owner";
import { registerBacklogRequests } from "../../electron/ipc/backlog-requests";
import type { MainFrameHandler, MainFrameRequest } from "../../electron/ipc/main-frame-ipc";
import { desktopIpc } from "../../contracts/ipc";

const fixtures = join(__dirname, "../fixtures/backlog-viewer/alpha");
const read = (name: string) => readFileSync(join(fixtures, name), "utf8");

type RawTask = Record<string, unknown> & { id: string };

test("parses output captured from backlog 1.57", () => {
  const raw = (JSON.parse(read("list.json")) as { tasks: RawTask[] }).tasks;
  const tasks = parseTaskList(read("list.json"));
  expect(tasks.map((task) => task.id)).toEqual([
    "TASK-1",
    "TASK-2",
    "TASK-3",
    "TASK-4",
    "TASK-5",
    "TASK-6",
    "TASK-7",
  ]);
  // Every captured task keeps its metadata, readiness and dates as Backlog.md printed them.
  for (const [index, task] of tasks.entries()) {
    const source = raw[index]!;
    expect(task).toEqual({
      id: source.id,
      title: source.title,
      status: source.status,
      ...(source.priority ? { priority: source.priority } : {}),
      ...(source.type ? { type: source.type } : {}),
      labels: source.labels,
      ...(source.milestone ? { milestone: source.milestone } : {}),
      dependencies: source.dependencies,
      acceptanceCriteriaCompleted: source.acceptanceCriteriaCompleted,
      acceptanceCriteriaCount: source.acceptanceCriteriaCount,
      isReady: source.isReady,
      ordinal: source.ordinal,
      createdAt: source.createdAt,
      ...(source.updatedAt ? { updatedAt: source.updatedAt } : {}),
    });
    expect(typeof source.isReady).toBe("boolean");
  }
  expect(tasks.map((task) => [task.id, task.isReady])).toEqual([
    ["TASK-1", true],
    ["TASK-2", false],
    ["TASK-3", false],
    ["TASK-4", true],
    ["TASK-5", true],
    ["TASK-6", false],
    ["TASK-7", false],
  ]);
  expect(tasks.find((task) => task.id === "TASK-2")).toMatchObject({
    title: "Sidebar polish",
    status: "To Do",
    priority: "high",
    labels: ["ui", "sidebar", "a11y"],
    acceptanceCriteriaCompleted: 1,
    acceptanceCriteriaCount: 3,
    dependencies: ["TASK-1", "TASK-6"],
    ordinal: 2000,
  });
  expect(tasks.find((task) => task.id === "TASK-1")?.updatedAt).toBeUndefined();
  expect(tasks.find((task) => task.id === "TASK-4")?.priority).toBeUndefined();

  const rawDetail = (JSON.parse(read("task-task-3.json")) as { task: RawTask }).task;
  const rawComments = rawDetail.comments as { body: string; createdAt: string }[];
  const detail = parseTaskView(read("task-task-3.json"));
  expect(detail).toMatchObject({
    id: "TASK-3",
    type: "feature",
    priority: "high",
    milestone: "m-0",
    labels: ["docs", "release"],
    dependencies: ["TASK-1"],
    isReady: false,
    createdAt: rawDetail.createdAt,
    updatedAt: rawDetail.updatedAt,
    description: "Write **release notes** for the next version.",
    implementationPlan: "1. Collect the changes\n2. Write the notes",
    implementationNotes: "Started from the changelog.\n\nReviewed a minute later.",
    finalSummary: "Notes drafted and linked.",
    references: ["https://example.com/release-notes", "docs/releasing.md"],
    acceptanceCriteria: [
      { text: "Notes list every change", checked: true },
      { text: "Notes are reviewed", checked: false },
    ],
  });
  expect(detail.comments).toEqual([
    {
      body: "First comment: drafted the outline.",
      createdAt: rawComments[0]!.createdAt,
      author: "ann",
    },
    { body: "Second comment: waiting for review.", createdAt: rawComments[1]!.createdAt },
  ]);
  expect(rawComments[0]!.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  expect(rawComments[1]!.createdAt).not.toBe(rawComments[0]!.createdAt);

  const plain = parseTaskView(read("task-task-1.json"));
  expect(plain.comments).toEqual([]);
  expect(plain.implementationPlan).toBeUndefined();

  expect(parseStatuses(read("statuses.txt"))).toEqual(["To Do", "In Progress", "Done"]);
  for (const name of readdirSync(fixtures).filter((file) => file.startsWith("task-"))) {
    const view = parseTaskView(read(name));
    const listed = tasks.find((task) => task.id === view.id);
    expect(listed, name).toBeDefined();
    expect(view).toMatchObject(listed!);
  }
});

test("refuses an unknown schema version", () => {
  const list = JSON.parse(read("list.json")) as Record<string, unknown>;
  const text = JSON.stringify({ ...list, schemaVersion: 2 });
  expect(() => parseTaskList(text)).toThrow(BacklogCliError);
  expect(() => parseTaskList(text)).toThrow("schema version 2");
  const view = JSON.parse(read("task-task-3.json")) as Record<string, unknown>;
  expect(() => parseTaskView(JSON.stringify({ ...view, schemaVersion: 2 }))).toThrow(
    "schema version 2",
  );
  expect(() => parseTaskList("not json")).toThrow(BacklogCliError);
});

test("rejects unknown repositories and malformed task ids", async () => {
  const calls: string[][] = [];
  const owner = new BacklogOwner({
    repositories: () => [{ id: "alpha-id", name: "alpha", path: "/tmp/alpha" }],
    hasBacklog: () => true,
    run: async (_cwd, args) => {
      calls.push([...args]);
      return { stdout: "" };
    },
    onChanged: () => {},
  });
  // The real registration, with the handler contract `mainFrameHandler` gives it:
  // the sender is checked, then `decode(raw)` runs, then the handler.
  const handlers = new Map<string, (raw: unknown) => unknown>();
  const contents = { id: 1, once: () => {} } as unknown as Electron.WebContents;
  const handle: MainFrameHandler = (channel, decode, handler) => {
    handlers.set(channel, (raw) =>
      handler(decode(raw), { contents } as unknown as MainFrameRequest),
    );
  };
  registerBacklogRequests(handle, owner);
  const invoke = async (channel: string, raw: unknown) => handlers.get(channel)!(raw);

  await expect(invoke(desktopIpc.getBacklogTasks, { repositoryId: "other-id" })).rejects.toThrow(
    "Unknown backlog repository",
  );
  await expect(
    invoke(desktopIpc.getBacklogTask, { repositoryId: "other-id", taskId: "TASK-1" }),
  ).rejects.toThrow("Unknown backlog repository");
  await expect(invoke(desktopIpc.watchBacklog, { repositoryId: "other-id" })).rejects.toThrow(
    "Unknown backlog repository",
  );
  for (const taskId of ["TASK-1; rm -rf /", "../x", "77", "", "TASK-1 --json"]) {
    await expect(
      invoke(desktopIpc.getBacklogTask, { repositoryId: "alpha-id", taskId }),
    ).rejects.toThrow();
  }
  await expect(invoke(desktopIpc.getBacklogTasks, { repositoryId: 4 })).rejects.toThrow();
  await expect(
    invoke(desktopIpc.getBacklogTask, { repositoryId: "", taskId: "TASK-1" }),
  ).rejects.toThrow();
  expect(calls).toEqual([]);

  // A well-formed request for a registered repository does reach the CLI.
  await invoke(desktopIpc.getBacklogTask, { repositoryId: "alpha-id", taskId: "TASK-1.2" });
  expect(calls).toEqual([["task", "view", "TASK-1.2", "--json"]]);
});
