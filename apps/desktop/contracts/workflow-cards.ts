import type { HostUiRequest } from "@pi-gui/session-driver";
import type { DesktopAppState, SessionExtensionDialogRecord } from "./desktop-state";
import {
  isDecisionType,
  resolvedValues,
  type LeadDecisionType,
  type LeadDecisionValue,
  type LeadDecisionSettings,
} from "./lead-decisions";
import { questionRequestIds } from "./question-dialogs";
import type { WorkflowNodeView, WorkflowView } from "./workflows";

export interface ThreadRef {
  readonly workspaceId: string;
  readonly sessionId: string;
}
export type CardState = Pick<DesktopAppState, "workflows" | "sessionExtensionUiBySession"> & {
  /** Absent means every type at its default. */
  readonly leadDecisions?: LeadDecisionSettings;
};

export interface ThreadCard {
  /** The thread whose card it is; answers go to it. */
  readonly owner: ThreadRef;
  readonly dialog: SessionExtensionDialogRecord;
  /** Set when a lead's card is drawn in its workflow thread. */
  readonly subtask?: { readonly taskId: string; readonly title: string };
}

/** The decision type of a card: its own type, `question` for an ask_user card that carries none, else none. */
export function cardDecisionType(
  dialog: SessionExtensionDialogRecord | HostUiRequest,
): LeadDecisionType | undefined {
  const type = (dialog as { readonly decisionType?: unknown }).decisionType;
  if (isDecisionType(type)) return type;
  return dialog.kind === "select" && dialog.askUser === true ? "question" : undefined;
}

/**
 * Whether a subtask lead's open card goes to the workflow lead, not to the user: only when the
 * card's type is "lead" in the workflow thread's settings. A card with no type never does.
 */
export function goesToWorkflowLead(
  dialog: SessionExtensionDialogRecord | HostUiRequest,
  workflowValues: Readonly<Record<LeadDecisionType, LeadDecisionValue>>,
): boolean {
  const type = cardDecisionType(dialog);
  return type !== undefined && workflowValues[type] === "lead";
}

/** The workflow thread's resolved settings. */
export function workflowDecisionValues(
  state: Pick<CardState, "leadDecisions">,
  workflow: WorkflowView,
): Record<LeadDecisionType, LeadDecisionValue> {
  return resolvedValues(state.leadDecisions, {
    rootWorkspaceId: workflow.projectWorkspaceId ?? workflow.workspaceId,
    sessionKey: `${workflow.workspaceId}:${workflow.sessionId}`,
  });
}

const sameThread = (left: ThreadRef, right: ThreadRef) =>
  left.workspaceId === right.workspaceId && left.sessionId === right.sessionId;

/** The workflow and subtask a thread leads, or undefined. Any node whose lead is `ref` counts, whatever its status. */
export function workflowLeadOf(
  workflows: readonly WorkflowView[],
  ref: ThreadRef,
): { readonly workflow: WorkflowView; readonly node: WorkflowNodeView } | undefined {
  for (const workflow of workflows) {
    const node = workflow.nodes.find((entry) => entry.lead && sameThread(entry.lead, ref));
    if (node) return { workflow, node };
  }
  return undefined;
}

function dialogsOf(state: CardState, ref: ThreadRef): readonly SessionExtensionDialogRecord[] {
  return (
    state.sessionExtensionUiBySession[`${ref.workspaceId}:${ref.sessionId}`]?.pendingDialogs ?? []
  );
}

/** A lead's open cards that wait for the user: every card that does not go to the workflow lead. */
export function leadCardsForUser(
  state: CardState,
  lead: ThreadRef,
): SessionExtensionDialogRecord[] {
  const workflow = workflowLeadOf(state.workflows, lead)?.workflow;
  const values = workflow ? workflowDecisionValues(state, workflow) : undefined;
  return dialogsOf(state, lead).filter((dialog) => !values || !goesToWorkflowLead(dialog, values));
}

/** The cards drawn in a thread's view, in order. */
export function threadCards(state: CardState, ref: ThreadRef): ThreadCard[] {
  if (workflowLeadOf(state.workflows, ref)) return [];
  const cards: ThreadCard[] = dialogsOf(state, ref).map((dialog) => ({ owner: ref, dialog }));
  const workflow = state.workflows.find((entry) => sameThread(entry, ref));
  if (!workflow) return cards;
  for (const node of workflow.nodes) {
    if (!node.lead) continue;
    for (const dialog of leadCardsForUser(state, node.lead)) {
      cards.push({
        owner: node.lead,
        dialog,
        subtask: { taskId: node.taskId, title: node.title },
      });
    }
  }
  return cards;
}

/** The request ids of every open question the thread's view draws, whichever card shows first. */
export function openQuestionIds(state: CardState, ref: ThreadRef): ReadonlySet<string> {
  return questionRequestIds(threadCards(state, ref).map((card) => card.dialog));
}

/** The cards the thread's view draws: a workflow thread shows one card at a time, other threads all of theirs. */
export function shownCards(state: CardState, ref: ThreadRef): ThreadCard[] {
  const cards = threadCards(state, ref);
  return state.workflows.some((workflow) => sameThread(workflow, ref)) ? cards.slice(0, 1) : cards;
}

/** The thread a desktop notification for this request names and opens, or undefined for none. */
export function notificationTarget(
  state: CardState,
  ref: ThreadRef,
  request: HostUiRequest,
): ThreadRef | undefined {
  const lead = workflowLeadOf(state.workflows, ref);
  if (!lead) return ref;
  if (goesToWorkflowLead(request, workflowDecisionValues(state, lead.workflow))) return undefined;
  return { workspaceId: lead.workflow.workspaceId, sessionId: lead.workflow.sessionId };
}
