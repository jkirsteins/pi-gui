import type { HostUiRequest } from "@pi-gui/session-driver";
import { descendantThreads, workflowTreeOf } from "./archive-family";
import type { DesktopAppState, SessionExtensionDialogRecord } from "./desktop-state";
import {
  isDecisionType,
  resolvedValues,
  type LeadDecisionType,
  type LeadDecisionValue,
  type LeadDecisionSettings,
} from "./lead-decisions";
import { questionRequestIds } from "./question-dialogs";
import {
  readOnlyEntryOf,
  taskLeadOf,
  topThreadOf,
  workflowLeadOf,
  WORKER_ROLE_LABELS,
} from "./task-threads";
import type { WorkflowView } from "./workflows";

export interface ThreadRef {
  readonly workspaceId: string;
  readonly sessionId: string;
}
export type CardState = Pick<
  DesktopAppState,
  "workflows" | "sessionExtensionUiBySession" | "workspaces" | "childThreadLinks"
> & {
  /** Absent means every type at its default. */
  readonly leadDecisions?: LeadDecisionSettings;
};

export interface ThreadCard {
  /** The thread whose card it is; answers go to it. */
  readonly owner: ThreadRef;
  readonly dialog: SessionExtensionDialogRecord;
  /** Set when a card of a thread of a workflow's subtask is drawn in its workflow thread. */
  readonly subtask?: { readonly taskId: string; readonly title: string };
  /** The raising thread's label, set for a card of a worker or helper drawn in its entry point. */
  readonly from?: string;
}

export interface CardRoute {
  /** The thread that shows the copy, or whose agent answers. */
  readonly entry: ThreadRef;
  /** The entry point's agent answers it; the user sees no copy. */
  readonly toAgent: boolean;
  /** Set in an epic. */
  readonly subtask?: { readonly taskId: string; readonly title: string };
  /** The raising thread's label. Set for a sub-thread card, not for a subtask lead's card. */
  readonly from?: string;
  /** The entry point's own ask_user still shows a card: its `question` value is "ask". */
  readonly entryAsksUser: boolean;
}

/** The decision type of a card, whatever thread raised it: its own type, else `question`. */
export function cardDecisionType(
  dialog: SessionExtensionDialogRecord | HostUiRequest,
): LeadDecisionType {
  const type = (dialog as { readonly decisionType?: unknown }).decisionType;
  return isDecisionType(type) ? type : "question";
}

/**
 * Whether the entry point's agent answers an open card, not the user: a choice or a confirmation
 * whose type is "lead" in the entry point's settings. A text prompt always waits for the user.
 */
function goesToEntryAgent(
  dialog: SessionExtensionDialogRecord | HostUiRequest,
  entryValues: Readonly<Record<LeadDecisionType, LeadDecisionValue>>,
): boolean {
  return (
    (dialog.kind === "select" || dialog.kind === "confirm") &&
    entryValues[cardDecisionType(dialog)] === "lead"
  );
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

/**
 * Whether the thread changes its own workflow's plan by itself: "Design and plan approval" is
 * "lead" for it, and it is no subtask lead, which never decides.
 */
export function decidesPlanChanges(
  state: Pick<CardState, "workflows" | "leadDecisions" | "workspaces">,
  ref: ThreadRef,
): boolean {
  if (workflowLeadOf(state.workflows, ref)) return false;
  const rootWorkspaceId =
    state.workspaces.find((workspace) => workspace.id === ref.workspaceId)?.rootWorkspaceId ??
    ref.workspaceId;
  const values = resolvedValues(state.leadDecisions, {
    rootWorkspaceId,
    sessionKey: `${ref.workspaceId}:${ref.sessionId}`,
  });
  return values.design === "lead";
}

const sameThread = (left: ThreadRef, right: ThreadRef) =>
  left.workspaceId === right.workspaceId && left.sessionId === right.sessionId;

function dialogsOf(
  state: Pick<CardState, "sessionExtensionUiBySession">,
  ref: ThreadRef,
): readonly SessionExtensionDialogRecord[] {
  return (
    state.sessionExtensionUiBySession[`${ref.workspaceId}:${ref.sessionId}`]?.pendingDialogs ?? []
  );
}

/** A lead's open cards that wait for the user: every card that does not go to the workflow lead. */
export function leadCardsForUser(
  state: Pick<CardState, "workflows" | "sessionExtensionUiBySession" | "leadDecisions">,
  lead: ThreadRef,
): SessionExtensionDialogRecord[] {
  const workflow = workflowLeadOf(state.workflows, lead)?.workflow;
  const values = workflow ? workflowDecisionValues(state, workflow) : undefined;
  return dialogsOf(state, lead).filter((dialog) => !values || !goesToEntryAgent(dialog, values));
}

const threadKey = (ref: ThreadRef) => `${ref.workspaceId}:${ref.sessionId}`;

/** The label of a worker or helper: its role label, else its thread's title. */
function threadLabel(state: CardState, ref: ThreadRef): string {
  const link = state.childThreadLinks.find(
    (entry) => entry.childWorkspaceId === ref.workspaceId && entry.childSessionId === ref.sessionId,
  );
  if (link?.role) return WORKER_ROLE_LABELS[link.role];
  const title = state.workspaces
    .find((workspace) => workspace.id === ref.workspaceId)
    ?.sessions.find((session) => session.id === ref.sessionId)?.title;
  return title ?? link?.title ?? "";
}

/**
 * Where an open card of `owner` goes besides its own thread, or undefined when it stays there.
 * A subtask lead's card goes to the workflow thread; a card of any other thread under a task lead
 * goes to that thread's entry point.
 */
export function cardRoute(
  state: CardState,
  owner: ThreadRef,
  dialog: SessionExtensionDialogRecord | HostUiRequest,
): CardRoute | undefined {
  const lead = workflowLeadOf(state.workflows, owner);
  if (lead) {
    const values = workflowDecisionValues(state, lead.workflow);
    return {
      entry: { workspaceId: lead.workflow.workspaceId, sessionId: lead.workflow.sessionId },
      toAgent: goesToEntryAgent(dialog, values),
      subtask: { taskId: lead.node.taskId, title: lead.node.title },
      entryAsksUser: values.question === "ask",
    };
  }
  const entry = readOnlyEntryOf(state, owner);
  if (!entry) return undefined;
  const workflow =
    entry.kind === "workflow"
      ? state.workflows.find((candidate) => sameThread(candidate, entry.thread))
      : undefined;
  const node = workflowLeadOf(state.workflows, topThreadOf(state.childThreadLinks, owner))?.node;
  const values = workflow
    ? workflowDecisionValues(state, workflow)
    : resolvedValues(state.leadDecisions, {
        rootWorkspaceId:
          state.workspaces.find((workspace) => workspace.id === entry.thread.workspaceId)
            ?.rootWorkspaceId ?? entry.thread.workspaceId,
        sessionKey: threadKey(entry.thread),
      });
  return {
    entry: entry.thread,
    toAgent: goesToEntryAgent(dialog, values),
    ...(workflow && node ? { subtask: { taskId: node.taskId, title: node.title } } : {}),
    from: threadLabel(state, owner),
    entryAsksUser: values.question === "ask",
  };
}

/** The cards drawn in a thread's view, in order. */
export function threadCards(state: CardState, ref: ThreadRef): ThreadCard[] {
  if (workflowLeadOf(state.workflows, ref)) return [];
  const cards: ThreadCard[] = dialogsOf(state, ref).map((dialog) => ({ owner: ref, dialog }));
  const runsWorkflow = state.workflows.some((entry) => sameThread(entry, ref));
  if (!runsWorkflow) {
    const lead = taskLeadOf(state, ref);
    if (!lead || !sameThread(lead, ref)) return cards;
  }
  const others = runsWorkflow
    ? workflowTreeOf(state, ref)
    : descendantThreads(state.childThreadLinks, ref);
  for (const owner of others) {
    for (const dialog of dialogsOf(state, owner)) {
      const route = cardRoute(state, owner, dialog);
      if (!route || route.toAgent || !sameThread(route.entry, ref)) continue;
      cards.push({
        owner,
        dialog,
        ...(route.subtask ? { subtask: route.subtask } : {}),
        ...(route.from ? { from: route.from } : {}),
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
  if (goesToEntryAgent(request, workflowDecisionValues(state, lead.workflow))) return undefined;
  return { workspaceId: lead.workflow.workspaceId, sessionId: lead.workflow.sessionId };
}
