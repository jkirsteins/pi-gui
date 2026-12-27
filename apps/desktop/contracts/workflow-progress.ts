import type { SessionExtensionUiStateRecord } from "./desktop-state";
import type { LeadDecisionSettings } from "./lead-decisions";
import { blockingDependencies, type WorkflowNodeView, type WorkflowView } from "./workflows";
import { leadCardsForUser } from "./workflow-cards";
import { isQueued } from "./workflow-order";

export type UiBySession = Readonly<Record<string, SessionExtensionUiStateRecord>>;

export type WorkflowNodeKind = "done" | "failed" | "needs-you" | "running" | "queued" | "waiting";

/** `leadDecisions` are the saved settings: a card the workflow lead decides does not wait for the user. */
export function workflowNodeKind(
  node: WorkflowNodeView,
  workflow: WorkflowView,
  ui: UiBySession,
  leadDecisions: LeadDecisionSettings | undefined,
): WorkflowNodeKind {
  if (node.status === "merged") return "done";
  if (node.status === "failed") return "failed";
  if (node.status === "running")
    return node.lead &&
      leadCardsForUser(
        { workflows: [workflow], sessionExtensionUiBySession: ui, leadDecisions },
        node.lead,
      ).length > 0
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

export function workflowCounts(
  workflow: WorkflowView,
  ui: UiBySession,
  leadDecisions: LeadDecisionSettings | undefined,
): WorkflowCounts {
  const kinds = workflow.nodes.map((node) => workflowNodeKind(node, workflow, ui, leadDecisions));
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
