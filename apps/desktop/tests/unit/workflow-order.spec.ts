import { expect, test } from "@playwright/test";
import {
  directBlockers,
  isQueued,
  milestoneName,
  relatedTasks,
  sharedBlockers,
  workflowSteps,
} from "../../contracts/workflow-order";
import type { WorkflowNodeStatus, WorkflowNodeView } from "../../contracts/workflows";

const node = (
  taskId: string,
  ordinal: number,
  waitsOn: string[],
  status: WorkflowNodeStatus,
): WorkflowNodeView => ({ taskId, title: taskId, ordinal, waitsOn, status });

const nodes = [
  node("TASK-1", 1, [], "merged"),
  node("TASK-2", 5, ["TASK-1"], "running"),
  node("TASK-3", 3, ["TASK-1", "TASK-2"], "waiting"),
  node("TASK-4", 4, ["TASK-2", "TASK-3"], "waiting"),
  node("TASK-5", 2, ["TASK-1"], "waiting"),
  node("TASK-6", 6, ["TASK-2"], "waiting"),
  node("TASK-7", 7, ["TASK-6"], "merged"),
  node("TASK-8", 8, ["TASK-6", "TASK-7"], "waiting"),
];
const byId = (id: string) => nodes.find((entry) => entry.taskId === id)!;

test("step, blocker and relation logic", () => {
  const steps = workflowSteps(nodes);
  expect(steps.map((step) => step.map((entry) => entry.taskId))).toEqual([
    ["TASK-1"],
    ["TASK-5", "TASK-2"],
    ["TASK-3", "TASK-6"],
    ["TASK-4", "TASK-7"],
    ["TASK-8"],
  ]);
  expect(directBlockers(byId("TASK-3"), nodes)).toEqual(["TASK-2"]);
  expect(directBlockers(byId("TASK-4"), nodes)).toEqual(["TASK-3"]);
  expect(directBlockers(byId("TASK-8"), nodes)).toEqual(["TASK-6"]);
  expect(directBlockers(byId("TASK-5"), nodes)).toEqual([]);
  expect(isQueued(byId("TASK-5"), nodes)).toBe(true);
  for (const id of ["TASK-2", "TASK-3", "TASK-1"]) expect(isQueued(byId(id), nodes)).toBe(false);
  expect(sharedBlockers(steps[2]!, nodes)).toEqual(["TASK-2"]);
  expect(sharedBlockers(steps[3]!, nodes)).toEqual([]);
  const related = relatedTasks("TASK-3", nodes);
  expect([...related.upstream].sort()).toEqual(["TASK-1", "TASK-2"]);
  expect([...related.downstream].sort()).toEqual(["TASK-4"]);
});

test("invalid stored graphs do not throw", () => {
  const stored = [
    node("TASK-1", 1, ["TASK-9"], "waiting"),
    node("TASK-2", 2, ["TASK-3"], "waiting"),
    node("TASK-3", 3, ["TASK-2"], "waiting"),
  ];
  const steps = workflowSteps(stored);
  expect(steps.map((step) => step.map((entry) => entry.taskId))).toEqual([
    ["TASK-1", "TASK-3"],
    ["TASK-2"],
  ]);
  const of = (id: string) => stored.find((entry) => entry.taskId === id)!;
  expect(directBlockers(of("TASK-1"), stored)).toEqual(["TASK-9"]);
  expect(directBlockers(of("TASK-2"), stored)).toEqual(["TASK-3"]);
  expect(directBlockers(of("TASK-3"), stored)).toEqual(["TASK-2"]);
  for (const entry of stored) expect(isQueued(entry, stored)).toBe(false);
});

test("a step without a milestone name falls back to its number", () => {
  expect(milestoneName(["Base", "Features"], 0)).toBe("Base");
  expect(milestoneName(["Base", "Features"], 1)).toBe("Features");
  expect(milestoneName(undefined, 1)).toBe("Step 2");
});
