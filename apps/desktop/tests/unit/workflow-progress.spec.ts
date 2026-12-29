import { expect, test } from "@playwright/test";
import type { SessionExtensionUiStateRecord } from "../../contracts/desktop-state";
import type { WorkflowNodeView, WorkflowView } from "../../contracts/workflows";
import { EMPTY_LEAD_DECISION_SETTINGS, withDecisionDefault } from "../../contracts/lead-decisions";
import { workflowBoard } from "../../contracts/workflow-board";
import { workflowCounts, workflowProgressText } from "../../contracts/workflow-progress";

const WS = "ws";

function node(
  n: number,
  status: WorkflowNodeView["status"],
  extra: Partial<WorkflowNodeView> = {},
): WorkflowNodeView {
  return {
    taskId: `TASK-1.${n}`,
    title: `Task ${n}`,
    ordinal: n,
    waitsOn: [],
    status,
    ...extra,
  };
}

function workflow(nodes: WorkflowNodeView[]): WorkflowView {
  return {
    id: "w",
    workspaceId: WS,
    sessionId: "W",
    parentTask: "TASK-1",
    parentTitle: "Epic",
    concurrency: 3,
    nodes,
  };
}

const lead = (id: string) => ({ workspaceId: WS, sessionId: id });

test("progress counts and subtitle text", () => {
  const ui: Record<string, SessionExtensionUiStateRecord> = {
    [`${WS}:L3`]: {
      statuses: [],
      widgets: [],
      notices: [],
      pendingDialogs: [
        { kind: "confirm", requestId: "c1", title: "Approve design: A", message: "Ready." },
      ],
    },
  };
  const first = workflow([
    node(1, "merged"),
    node(2, "merged"),
    node(3, "running", { lead: lead("L3") }),
    node(4, "running", { lead: lead("L4") }),
    node(5, "failed"),
    node(6, "waiting", { waitsOn: ["TASK-1.3"] }),
    node(7, "waiting", { waitsOn: ["TASK-1.3"] }),
  ]);
  const counts = workflowCounts(first, ui, undefined);
  expect(counts).toEqual({ total: 7, merged: 2, needsYou: 1, failed: 1, running: 1, skipped: 0 });
  expect(workflowProgressText(counts)).toBe("2 of 7 merged - 1 needs you - 1 failed - 1 running");

  const second = workflow([
    node(1, "waiting", { waitsOn: ["TASK-1.9"] }),
    node(2, "waiting", { waitsOn: ["TASK-1.9"] }),
    node(3, "waiting", { waitsOn: ["TASK-1.9"] }),
  ]);
  expect(workflowProgressText(workflowCounts(second, {}, undefined))).toBe("0 of 3 merged");
});

test("a card the workflow lead decides does not count as needs you", () => {
  const ui: Record<string, SessionExtensionUiStateRecord> = {
    [`${WS}:L1`]: {
      statuses: [],
      widgets: [],
      notices: [],
      pendingDialogs: [
        {
          kind: "confirm",
          requestId: "c1",
          title: "Approve design: A",
          message: "Ready.",
          decisionType: "design",
        },
      ],
    },
  };
  const epic = workflow([node(1, "running", { lead: lead("L1") })]);
  const leadDecides = withDecisionDefault(EMPTY_LEAD_DECISION_SETTINGS, WS, "design", "lead");

  expect(workflowCounts(epic, ui, undefined)).toMatchObject({ needsYou: 1, running: 0 });
  expect(workflowBoard(epic, ui, undefined).approvals).toHaveLength(1);

  expect(workflowCounts(epic, ui, leadDecides)).toMatchObject({ needsYou: 0, running: 1 });
  const board = workflowBoard(epic, ui, leadDecides);
  expect(board.approvals).toEqual([]);
  expect(board.attention).toEqual([]);
});

test("a skipped subtask is settled but neither done nor failed", () => {
  const nodes = (third: WorkflowNodeView["status"]) => [
    node(1, "merged"),
    node(2, "skipped"),
    node(3, third),
    node(4, "waiting", { waitsOn: ["TASK-1.2"] }),
    node(5, "waiting", { waitsOn: ["TASK-1.2", "TASK-1.4"] }),
  ];
  const first = workflow(nodes("failed"));
  const counts = workflowCounts(first, {}, undefined);
  expect(counts).toEqual({
    total: 5,
    merged: 1,
    failed: 1,
    skipped: 1,
    needsYou: 0,
    running: 0,
  });
  expect(workflowProgressText(counts)).toBe("1 of 5 merged - 1 failed - 1 skipped");

  const board = workflowBoard(first, {}, undefined);
  const labels = Object.fromEntries(
    board.steps.flatMap((step) => step.rows.map((row) => [row.node.taskId, row.state.label])),
  );
  expect(labels["TASK-1.2"]).toBe("Skipped");
  expect(labels["TASK-1.4"]).toBe("Ready - queued");
  expect(labels["TASK-1.5"]).toBe("Waiting on TASK-1.4");
  expect(board.attention.map((entry) => entry.node.taskId)).toEqual(["TASK-1.3"]);
  expect(board.steps[0]!.complete).toBe(false);

  const settled = workflowBoard(workflow(nodes("skipped")), {}, undefined).steps[0]!;
  expect(settled).toMatchObject({ complete: true, done: 1 });
});
