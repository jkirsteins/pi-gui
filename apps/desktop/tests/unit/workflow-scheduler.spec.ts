import { expect, test } from "@playwright/test";
import type {
  WorkflowEdge,
  WorkflowNode,
  WorkflowNodeStatus,
  WorkflowRecord,
} from "../../contracts/workflows";
import { nextStarts, subtaskResult } from "../../electron/workflows/workflow-scheduler";

function node(
  taskId: string,
  status: WorkflowNodeStatus,
  waitsOn: WorkflowEdge[] = [],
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
  const design = (taskId: string): WorkflowEdge => ({ taskId, kind: "design" });
  const order = (taskId: string): WorkflowEdge => ({ taskId, kind: "order" });
  expect(
    nextStarts(workflow([node("A", "running"), node("B", "waiting", [design("A")])]), false),
  ).toEqual([]);
  expect(
    nextStarts(workflow([node("A", "merged"), node("B", "waiting", [design("A")])]), false),
  ).toEqual(["B"]);
  expect(
    nextStarts(workflow([node("A", "running"), node("B", "waiting", [order("A")])]), false),
  ).toEqual(["B"]);
  expect(
    nextStarts(workflow([node("A", "failed"), node("B", "waiting", [order("A")])]), false),
  ).toEqual([]);
  expect(
    nextStarts(workflow([node("A", "merged"), node("B", "waiting", [design("A")])]), false),
  ).toEqual(["B"]);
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
  ]).toEqual(["running", "merged", "failed", "failed", "merged"]);
});
