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
import {
  decodeBacklogRepositoryRequest,
  decodeBacklogTaskRequest,
} from "../../electron/ipc/backlog-requests";

const fixtures = join(__dirname, "../fixtures/backlog-viewer/alpha");
const read = (name: string) => readFileSync(join(fixtures, name), "utf8");

test("parses output captured from backlog 1.57", () => {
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
  const second = tasks.find((task) => task.id === "TASK-2");
  expect(second).toMatchObject({
    title: "Sidebar polish",
    status: "To Do",
    priority: "high",
    labels: ["ui", "sidebar", "a11y"],
    acceptanceCriteriaCompleted: 1,
    acceptanceCriteriaCount: 3,
    dependencies: ["TASK-1"],
    ordinal: 2000,
  });
  expect(second?.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  expect(tasks.find((task) => task.id === "TASK-1")?.updatedAt).toBeUndefined();
  expect(tasks.find((task) => task.id === "TASK-4")?.priority).toBeUndefined();

  const detail = parseTaskView(read("task-task-3.json"));
  expect(detail).toMatchObject({
    id: "TASK-3",
    type: "feature",
    priority: "high",
    labels: ["docs", "release"],
    description: "Write **release notes** for the next version.",
    implementationPlan: "1. Collect the changes\n2. Write the notes",
    implementationNotes: "Started from the changelog.",
    finalSummary: "Notes drafted and linked.",
    references: ["https://example.com/release-notes", "docs/releasing.md"],
    acceptanceCriteria: [
      { text: "Notes list every change", checked: true },
      { text: "Notes are reviewed", checked: false },
    ],
  });
  expect(detail.comments).toHaveLength(2);
  expect(detail.comments[0]).toMatchObject({
    body: "First comment: drafted the outline.",
    author: "ann",
  });
  expect(detail.comments[0]?.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  expect(detail.comments[1]?.author).toBeUndefined();

  const plain = parseTaskView(read("task-task-1.json"));
  expect(plain.comments).toEqual([]);
  expect(plain.implementationPlan).toBeUndefined();

  expect(parseStatuses(read("statuses.txt"))).toEqual(["To Do", "In Progress", "Done"]);
  for (const name of readdirSync(fixtures).filter((file) => file.startsWith("task-"))) {
    expect(() => parseTaskView(read(name))).not.toThrow();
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

  await expect(owner.getTasks("other-id")).rejects.toThrow("Unknown backlog repository");
  await expect(owner.getTask("other-id", "TASK-1")).rejects.toThrow("Unknown backlog repository");
  for (const taskId of ["TASK-1; rm -rf /", "../x", "77", "", "TASK-1 --json"]) {
    expect(() => decodeBacklogTaskRequest({ repositoryId: "alpha-id", taskId })).toThrow();
    await expect(owner.getTask("alpha-id", taskId)).rejects.toThrow("Invalid task id");
  }
  expect(() => decodeBacklogTaskRequest({ repositoryId: "", taskId: "TASK-1" })).toThrow();
  expect(() => decodeBacklogRepositoryRequest({ repositoryId: 4 })).toThrow();
  expect(decodeBacklogTaskRequest({ repositoryId: "alpha-id", taskId: "TASK-1.2" })).toEqual({
    repositoryId: "alpha-id",
    taskId: "TASK-1.2",
  });
  expect(calls).toEqual([]);
});
