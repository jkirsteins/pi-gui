import { expect, test } from "@playwright/test";
import type { WorkflowNode, WorkflowNodeStatus, WorkflowRecord } from "../../contracts/workflows";
import { nextStarts, subtaskResult } from "../../electron/workflows/workflow-scheduler";

function node(
  taskId: string,
  status: WorkflowNodeStatus,
  waitsOn: string[] = [],
  ordinal = 0,
): WorkflowNode {
  return { taskId, title: taskId, ordinal, waitsOn, status };
}

function workflow(nodes: WorkflowNode[], concurrency = 3): WorkflowRecord {
  return {
    id: "w",
    workspaceId: "ws",
    sessionId: "s",
    projectWorkspaceId: "ws",
    parentTask: "TASK-1",
    parentTitle: "Epic",
    concurrency,
    nodes,
  };
}

test("start and wait decisions", () => {
  const starts = (nodes: WorkflowNode[]) => nextStarts(workflow(nodes), false);
  expect(starts([node("A", "running"), node("B", "waiting", ["A"])])).toEqual([]);
  expect(starts([node("A", "merged"), node("B", "waiting", ["A"])])).toEqual(["B"]);
  expect(starts([node("A", "failed"), node("B", "waiting", ["A"])])).toEqual([]);
  expect(starts([node("A", "skipped"), node("B", "waiting", ["A"])])).toEqual(["B"]);
  expect(starts([node("A", "merged"), node("B", "waiting", ["A"])])).toEqual(["B"]);
  expect(
    nextStarts(
      workflow([
        node("R", "running"),
        node("D", "waiting", [], 4),
        node("C", "waiting", [], 3),
        node("B", "waiting", [], 2),
        node("A", "waiting", [], 1),
      ]),
      false,
    ),
  ).toEqual(["A", "B"]);
  expect(nextStarts(workflow([node("A", "waiting")]), true)).toEqual([]);
});

test("a subtask's result comes from its lead's task state", () => {
  expect([
    subtaskResult("running", { stage: "monitor" }),
    subtaskResult("running", { stage: "done" }),
    subtaskResult("running", { stage: "done", outcome: "closed" }),
    subtaskResult("running", { stage: "done", outcome: "completed" }),
    subtaskResult("merged", undefined),
    subtaskResult("merged", { stage: "done", outcome: "closed" }),
    subtaskResult("failed", { stage: "done", outcome: "completed" }),
    subtaskResult("failed", { stage: "done" }),
    subtaskResult("failed", { stage: "discuss" }),
    subtaskResult("failed", undefined),
    subtaskResult("skipped", undefined),
    subtaskResult("skipped", { stage: "done", outcome: "closed" }),
    subtaskResult("skipped", { stage: "done", outcome: "completed" }),
  ]).toEqual([
    "running",
    "merged",
    "failed",
    "merged",
    "merged",
    "merged",
    "merged",
    "merged",
    "failed",
    "failed",
    "skipped",
    "skipped",
    "skipped",
  ]);
});
