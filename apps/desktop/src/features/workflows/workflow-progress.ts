import type { SessionExtensionUiStateRecord } from "../../../contracts/desktop-state";
import {
  blockingDependencies,
  type WorkflowNodeView,
  type WorkflowView,
} from "../../../contracts/workflows";
import { leadCardsForUser } from "../../../contracts/workflow-cards";
import { isQueued } from "../../../contracts/workflow-order";

export type UiBySession = Readonly<Record<string, SessionExtensionUiStateRecord>>;

export type WorkflowNodeKind = "done" | "failed" | "needs-you" | "running" | "queued" | "waiting";

export function workflowNodeKind(
  node: WorkflowNodeView,
  workflow: WorkflowView,
  ui: UiBySession,
): WorkflowNodeKind {
  if (node.status === "merged") return "done";
  if (node.status === "failed") return "failed";
  if (node.status === "running")
    return node.lead &&
      leadCardsForUser({ workflows: [workflow], sessionExtensionUiBySession: ui }, node.lead)
        .length > 0
      ? "needs-you"
      : "running";
  return isQueued(node, workflow.nodes) ? "queued" : "waiting";
}

export interface WorkflowCounts {
  readonly total: number;
  readonly merged: number;
  readonly needsYou: number;
  readonly failed: number;
  readonly running: number;
}

export function workflowCounts(workflow: WorkflowView, ui: UiBySession): WorkflowCounts {
  const kinds = workflow.nodes.map((node) => workflowNodeKind(node, workflow, ui));
  const count = (kind: WorkflowNodeKind) => kinds.filter((entry) => entry === kind).length;
  return {
    total: workflow.nodes.length,
    merged: count("done"),
    needsYou: count("needs-you"),
    failed: count("failed"),
    running: count("running"),
  };
}

export function workflowProgressText(counts: WorkflowCounts): string {
  return [
    `${counts.merged} of ${counts.total} merged`,
    counts.needsYou > 0 ? `${counts.needsYou} needs you` : null,
    counts.failed > 0 ? `${counts.failed} failed` : null,
    counts.running > 0 ? `${counts.running} running` : null,
  ]
    .filter((part) => part !== null)
    .join(" - ");
}
