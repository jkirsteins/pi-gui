import type { SessionExtensionUiStateRecord } from "./desktop-state";
import type { LeadDecisionSettings } from "./lead-decisions";
import {
  workflowCounts as coreWorkflowCounts,
  workflowProgressText as coreWorkflowProgressText,
} from "./client-core";
import { planOf, subtaskText } from "./thread-list-facts";
import type { WorkflowNodeView, WorkflowView } from "./workflows";
import { leadCardsForUser } from "./workflow-cards";

export type UiBySession = Readonly<Record<string, SessionExtensionUiStateRecord>>;

export type WorkflowNodeKind =
  "done" | "failed" | "needs-you" | "running" | "queued" | "waiting" | "skipped";

/** The kinds, in the core's order. */
const KINDS: readonly WorkflowNodeKind[] = [
  "done",
  "failed",
  "needs-you",
  "running",
  "queued",
  "waiting",
  "skipped",
];

/** `leadDecisions` are the saved settings: a card the workflow lead decides does not wait for the user. */
export function workflowNodeKind(
  node: WorkflowNodeView,
  workflow: WorkflowView,
  ui: UiBySession,
  leadDecisions: LeadDecisionSettings | undefined,
): WorkflowNodeKind {
  const leadWaits =
    node.status === "running" &&
    node.lead !== undefined &&
    leadCardsForUser(
      { workflows: [workflow], sessionExtensionUiBySession: ui, leadDecisions },
      node.lead,
    ).length > 0;
  return KINDS[planOf(workflow.nodes).nodeKind(subtaskText(node), leadWaits)]!;
}

export interface WorkflowCounts {
  readonly total: number;
  readonly merged: number;
  readonly needsYou: number;
  readonly failed: number;
  readonly running: number;
  readonly skipped: number;
}

export function workflowCounts(
  workflow: WorkflowView,
  ui: UiBySession,
  leadDecisions: LeadDecisionSettings | undefined,
): WorkflowCounts {
  const kinds = workflow.nodes.map((node) =>
    KINDS.indexOf(workflowNodeKind(node, workflow, ui, leadDecisions)),
  );
  const [total, merged, needsYou, failed, running, skipped] = coreWorkflowCounts(
    Uint8Array.from(kinds),
  );
  return {
    total: total!,
    merged: merged!,
    needsYou: needsYou!,
    failed: failed!,
    running: running!,
    skipped: skipped!,
  };
}

export function workflowProgressText(counts: WorkflowCounts): string {
  return coreWorkflowProgressText(
    counts.total,
    counts.merged,
    counts.needsYou,
    counts.failed,
    counts.running,
    counts.skipped,
  );
}
