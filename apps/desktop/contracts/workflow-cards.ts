import type { HostUiRequest } from "@pi-gui/session-driver";
import { leadCardsForUser as coreLeadCardsForUser } from "./client-core";
import type { DesktopAppState, SessionExtensionDialogRecord } from "./desktop-state";
import {
  isDecisionType,
  resolvedValues,
  type LeadDecisionType,
  type LeadDecisionValue,
  type LeadDecisionSettings,
} from "./lead-decisions";
import { questionRequestIds } from "./question-dialogs";
import { WORKER_ROLE_LABELS } from "./task-threads";
import {
  cardInput,
  dialogFacts,
  refOf,
  refsFrom,
  threadTree,
  treeTitles,
  WORKER_ROLES,
  workflowFacts,
  type Ref,
} from "./thread-list-facts";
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
  /** The subtask a card drawn in a workflow thread is about. */
  readonly subtask?: { readonly taskId: string; readonly title: string };
  /** The label of the worker or helper thread a card drawn in an entry point is about. */
  readonly from?: string;
}

export interface CardRoute {
  /** The thread that shows the copy, or whose agent gets the card. */
  readonly entry: ThreadRef;
  /** The card goes to the entry point's agent as a message; the user sees no copy. */
  readonly toAgent: boolean;
  /** The entry point's agent decides it; else it puts the card to the user. */
  readonly agentDecides: boolean;
  /** Set in an epic. */
  readonly subtask?: { readonly taskId: string; readonly title: string };
  /** The raising thread's label. Set for a sub-thread card, not for a subtask lead's card. */
  readonly from?: string;
}

/** The decision type of a card, whatever thread raised it: its own type, else `question`. */
export function cardDecisionType(
  dialog: SessionExtensionDialogRecord | HostUiRequest,
): LeadDecisionType {
  const type = (dialog as { readonly decisionType?: unknown }).decisionType;
  return isDecisionType(type) ? type : "question";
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

const settingsText = (settings: LeadDecisionSettings | undefined) => JSON.stringify(settings ?? {});

const NO_LINKS: CardState["childThreadLinks"] = [];

/**
 * Whether the thread changes its own workflow's plan by itself: "Design and plan approval" is
 * "lead" for it, and it is no subtask lead, which never decides.
 */
export function decidesPlanChanges(
  state: Pick<CardState, "workflows" | "leadDecisions" | "workspaces">,
  ref: ThreadRef,
): boolean {
  return threadTree({
    workflows: state.workflows,
    workspaces: state.workspaces,
    links: NO_LINKS,
  }).decidesPlanChanges(ref.workspaceId, ref.sessionId, settingsText(state.leadDecisions));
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

/** A lead's open cards that the user decides: every card the workflow lead does not decide itself. */
export function leadCardsForUser(
  state: Pick<CardState, "workflows" | "sessionExtensionUiBySession" | "leadDecisions">,
  lead: ThreadRef,
): SessionExtensionDialogRecord[] {
  const dialogs = dialogsOf(state, lead);
  if (!dialogs.length) return [];
  const places = coreLeadCardsForUser(
    JSON.stringify({
      workflows: workflowFacts(state.workflows),
      lead: refOf(lead),
      dialogs: { [`${lead.workspaceId}:${lead.sessionId}`]: dialogs.map(dialogFacts) },
      settings: state.leadDecisions ?? {},
    }),
  );
  return Array.from(places, (place) => dialogs[place]!);
}

interface Source {
  readonly role?: number;
  readonly title?: number;
}

interface Subtask {
  readonly workflow: number;
  readonly node: number;
}

const subtaskOf = (state: CardState, { workflow, node }: Subtask) => {
  const { taskId, title } = state.workflows[workflow]!.nodes[node]!;
  return { taskId, title };
};

/** The label of a worker or helper: its role label, else its thread's title. */
const labelOf = (titles: readonly string[], { role, title }: Source): string =>
  role === undefined ? titles[title!]! : WORKER_ROLE_LABELS[WORKER_ROLES[role]!];

const cardSource = (state: CardState) => ({
  workflows: state.workflows,
  workspaces: state.workspaces,
  links: state.childThreadLinks,
});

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
  const found = threadTree(cardSource(state)).route(
    owner.workspaceId,
    owner.sessionId,
    JSON.stringify(dialogFacts(dialog)),
    settingsText(state.leadDecisions),
  );
  if (found === undefined) return undefined;
  const route = JSON.parse(found) as {
    readonly entry: Ref;
    readonly toAgent: boolean;
    readonly agentDecides: boolean;
    readonly subtask: Subtask | null;
    readonly from: Source | null;
  };
  return {
    entry: { workspaceId: route.entry[0], sessionId: route.entry[1] },
    toAgent: route.toAgent,
    agentDecides: route.agentDecides,
    ...(route.subtask ? { subtask: subtaskOf(state, route.subtask) } : {}),
    ...(route.from ? { from: labelOf(treeTitles(cardSource(state)), route.from) } : {}),
  };
}

/** The cards drawn in a thread's view, in order. */
export function threadCards(state: CardState, ref: ThreadRef): ThreadCard[] {
  const input = cardInput(state.sessionExtensionUiBySession, state.leadDecisions);
  // With no open card anywhere there is nothing to route.
  if (Object.keys(input.dialogs).length === 0) return [];
  const cards = JSON.parse(
    threadTree(cardSource(state)).cards(ref.workspaceId, ref.sessionId, input.text),
  ) as {
    readonly owner: Ref;
    readonly dialog: number;
    readonly subtask: Subtask | null;
    readonly from: Source | null;
  }[];
  return cards.map((card) => {
    const owner = { workspaceId: card.owner[0], sessionId: card.owner[1] };
    const dialog = dialogsOf(state, owner)[card.dialog]!;
    // A card an entry point's agent wrote for the user names the thread it is about itself.
    const about = dialog.kind === "select" ? dialog : undefined;
    const subtask = card.subtask ? subtaskOf(state, card.subtask) : about?.subtask;
    const from = card.from ? labelOf(treeTitles(cardSource(state)), card.from) : about?.from;
    return {
      owner,
      dialog,
      ...(subtask ? { subtask } : {}),
      ...(from ? { from } : {}),
    };
  });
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
  const target = threadTree(cardSource(state)).notificationTarget(
    ref.workspaceId,
    ref.sessionId,
    JSON.stringify(dialogFacts(request)),
    settingsText(state.leadDecisions),
  );
  return target ? refsFrom(target)[0] : undefined;
}
