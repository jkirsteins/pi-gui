import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { type AppSender, type HostUiResponse, type SessionRef } from "@pi-gui/session-driver";
import type { SessionExtensionDialogRecord } from "../../contracts/desktop-state";
import { splitQuestionTitle } from "../../contracts/question-dialogs";
import {
  DECISION_LABELS,
  decisionEntryMessage,
  type DecisionEntryMessage,
  type LeadDecisionType,
} from "../../contracts/lead-decisions";
import { cardDecisionType, type CardRoute } from "../../contracts/workflow-cards";
import { nextMilestones, planShape } from "../../contracts/workflow-order";
import {
  changePlan,
  type PlanChange,
  type PlanChangeResult,
  type WorkflowNode,
  type WorkflowRecord,
  type WorkflowView,
  workflowView,
} from "../../contracts/workflows";
import { readState } from "../../../../plugins/lifecycle/src/state";
import { fetchBase, readProjectBase } from "../platform/files/base-branch-sync";
import { answerRecord } from "./workflow-runtime";
import { nextStarts, subtaskResult } from "./workflow-scheduler";

const run = promisify(execFile);

export interface WorkflowSender {
  readonly appSender: AppSender;
  /** The thread behind the message, when one exists. */
  readonly thread?: SessionRef;
}

export interface WorkflowOwnerHost {
  workflows(): readonly WorkflowRecord[];
  /** Replaces the records, saves them and publishes the board state. */
  saveWorkflows(workflows: readonly WorkflowRecord[]): Promise<void>;
  workspacePath(workspaceId: string): string | undefined;
  isArchived(ref: SessionRef): boolean;
  /** The thread's archive has started but has not landed (or failed) yet. */
  isArchiving(ref: SessionRef): boolean;
  /** The thread's pause tree is pausing or paused: no new lead starts. */
  isPaused(ref: SessionRef): boolean;
  /** The session's status is "running". */
  isRunning(ref: SessionRef): boolean;
  /**
   * Archives the thread and every thread it started, as the sidebar's Archive does. False when the
   * lead's closing turn was started instead: a later pass archives it. With `wait` the call waits
   * for that turn and always archives.
   */
  archiveLead(ref: SessionRef, options?: { readonly wait?: boolean }): Promise<boolean>;
  threadTitle(ref: SessionRef): string;
  /** Starts a thread in a new worktree of the project, branched from `startPoint`. */
  startLead(input: {
    projectWorkspaceId: string;
    title: string;
    startPoint: string;
    /** The workflow thread's session id, for the lead's workflow flag. */
    workflowSessionId: string;
  }): Promise<{ ref: SessionRef; path: string }>;
  /** Puts a message on the thread's queue and resolves once it is queued; an idle thread starts it. Never waits for a run. */
  deliver(ref: SessionRef, text: string, sender: WorkflowSender): Promise<unknown>;
  /** Publishes the board state again, without saving. */
  publishWorkflows(): void;
  /** A thread's open cards, oldest first. */
  pendingDialogs(ref: SessionRef): readonly SessionExtensionDialogRecord[];
  /** Every thread with at least one open card. */
  openDialogThreads(): readonly SessionRef[];
  /** Whether the thread changes its own workflow plan with no card. */
  decidesPlanChanges(ref: SessionRef): boolean;
  /** Where an open card of `owner` goes besides its own thread, or undefined when it stays there. */
  cardRoute(owner: SessionRef, dialog: SessionExtensionDialogRecord): CardRoute | undefined;
  /** Adds a note to a thread's transcript that the model reads on its next turn; it starts no turn. */
  appendNote(
    ref: SessionRef,
    note: { readonly customType: string; readonly text: string; readonly details?: unknown },
  ): Promise<void>;
  /** `appendNote` once per id; true when the thread's session has the note. */
  appendNoteOnce(
    ref: SessionRef,
    id: string,
    note: { readonly customType: string; readonly text: string; readonly details?: unknown },
  ): Promise<boolean>;
  /** Answers a thread's open card, as the user's click does. */
  respond(ref: SessionRef, response: HostUiResponse): Promise<void>;
}

/** Who decided an answer, and why. A self-made answer needs a cost and an impact too. */
export interface AnswerDecision {
  readonly decidedBy: "workflow" | "user";
  readonly reason: string;
  readonly cost?: string;
  readonly impact?: string;
}

export type AnswerResult =
  | {
      readonly answered: true;
      /** Absent in a plain task. */
      readonly taskId?: string;
      readonly title?: string;
      /** The raising thread's label, for a sub-thread card. */
      readonly from?: string;
      readonly question: string;
      /** The decision entry for the workflow thread, when the workflow lead decided. */
      readonly entry?: DecisionEntryMessage;
    }
  | { readonly answered: false; readonly reason: string };

/** A card the entry point's agent writes for the user about a card sent to it. */
export interface UserQuestion {
  readonly questionId: string;
  readonly question: string;
  readonly context: string;
  /** What the user picks, and the answer that goes to the asking thread for it. */
  readonly options: readonly { readonly label: string; readonly answer: string }[];
  /** Why the user is asked although the type is the agent's to decide. */
  readonly askReason?: string;
}

export type PutResult =
  | {
      readonly put: true;
      readonly title: string;
      readonly labels: readonly string[];
      readonly decisionType: LeadDecisionType;
      /** The asking thread, as the agent is told. */
      readonly where: string;
      /** The asking thread, as the record of the card names it. */
      readonly subtask?: { readonly taskId: string; readonly title: string };
      readonly from?: string;
      /** The asking thread itself. The open card gets its labels from it. */
      readonly aboutThread: readonly [workspaceId: string, sessionId: string];
      /** The card this card is about, and the answer each option sends to it. */
      readonly passOn: { readonly card: string; readonly answers: readonly string[] };
    }
  | { readonly put: false; readonly reason: string };

type RelayedCard = Extract<SessionExtensionDialogRecord, { kind: "select" | "confirm" }>;

export const PUT_QUESTION_TOOL = "put_subtask_question_to_user";

const oneLine = (text: string) => text.trim().replace(/\s+/g, " ");

/** What the entry point's agent does with a card sent to it. */
function cardInstruction(dialog: RelayedCard, agentDecides: boolean): string {
  const label = DECISION_LABELS[cardDecisionType(dialog)];
  if (!agentDecides)
    return `${label} is set to Ask me for this thread, so the user decides and you do not. Put it to the user with ${PUT_QUESTION_TOOL} and this question id. Do not copy the card: say in your own words what is decided, what each option gives and costs for the user's goal, and which option you recommend.`;
  const answers =
    dialog.kind === "select"
      ? "The answer can be one of the options or your own text."
      : "The answer is Confirm or Decline.";
  return `${label} is set to Lead decides for this thread, so you decide. Answer it with answer_subtask_question, decided_by workflow, with a reason, a cost and an impact. ${answers} When what you know does not make the answer clear, pick the answer that can be undone. Only when the answer is the user's own to give, put it to them with ${PUT_QUESTION_TOOL} and ask_reason.`;
}

/** The asking thread of a card, as an agent and the user read it. */
function askerOf(route: CardRoute, parentTask?: string): string {
  const subtask = route.subtask
    ? `subtask ${route.subtask.taskId} (${route.subtask.title})${parentTask ? ` of the epic workflow for ${parentTask}` : ""}`
    : "this task";
  return route.from ? `the ${route.from} thread of ${subtask}` : subtask;
}

/** The card the user sees: the agent's words, then where the question comes from and what each pick sends there. */
export function userCardTitle(
  input: Pick<UserQuestion, "question" | "context" | "options">,
  origin: { readonly where: string; readonly heading: string },
  asked?: { readonly label: string; readonly reason: string },
): string {
  const why = asked
    ? `**Why you are asked:** ${asked.reason} (${asked.label} is set to Lead decides.)\n\n`
    : "";
  const sends = input.options.map((option) => `- ${option.label}: "${oneLine(option.answer)}"`);
  return [
    oneLine(input.question),
    `${why}${input.context.trim()}`,
    "---",
    `Asked for ${origin.where}. Its own question: "${origin.heading}"`,
    ["Your pick sends this answer there:", ...sends].join("\n"),
  ].join("\n\n");
}

/** The message that sends a lead's confirmation card to the workflow thread. */
export function cardNotice(
  workflow: WorkflowRecord,
  node: WorkflowNode,
  dialog: Extract<SessionExtensionDialogRecord, { kind: "confirm" }>,
  agentDecides: boolean,
): string {
  const { heading } = splitQuestionTitle(dialog.title);
  const message = dialog.message.trim();
  return [
    `Card: ${heading}`,
    `Subtask ${node.taskId} (${node.title}) of the epic workflow for ${workflow.parentTask} shows this confirmation card. Its lead waits for the answer.`,
    ...(message
      ? ["Context:", message.length > 1500 ? `${message.slice(0, 1500)} ...` : message]
      : []),
    "Answers: Confirm | Decline",
    `Question id: ${dialog.requestId}`,
    cardInstruction(dialog, agentDecides),
  ].join("\n");
}

/** The message that sends a lead's choice card to the workflow thread. */
export function questionNotice(
  workflow: WorkflowRecord,
  node: WorkflowNode,
  dialog: Extract<SessionExtensionDialogRecord, { kind: "select" }>,
  agentDecides: boolean,
): string {
  const { heading, context } = splitQuestionTitle(dialog.title);
  return [
    `Question: ${heading}`,
    `Subtask ${node.taskId} (${node.title}) of the epic workflow for ${workflow.parentTask} ${dialog.askUser === true ? "asks this with ask_user" : "shows this card"}. Its lead waits for the answer.`,
    ...(context ? ["Context:", context] : []),
    `Options: ${dialog.options.join(" | ")}`,
    `Question id: ${dialog.requestId}`,
    cardInstruction(dialog, agentDecides),
  ].join("\n");
}

/** The message that sends a worker's or helper's card to its entry point. */
export function subThreadCardNotice(
  route: CardRoute,
  dialog: RelayedCard,
  parentTask?: string,
): string {
  const split = splitQuestionTitle(dialog.title);
  const context = dialog.kind === "select" ? split.context : dialog.message.trim();
  return [
    `Card: ${split.heading}`,
    `This card is shown by ${askerOf(route, parentTask)}. It waits for the answer.`,
    ...(context
      ? ["Context:", context.length > 1500 ? `${context.slice(0, 1500)} ...` : context]
      : []),
    dialog.kind === "select"
      ? `Options: ${dialog.options.join(" | ")}`
      : "Answers: Confirm | Decline",
    `Question id: ${dialog.requestId}`,
    cardInstruction(dialog, route.agentDecides),
  ].join("\n");
}

async function git(cwd: string, ...args: string[]): Promise<string> {
  try {
    return (await run("git", args, { cwd })).stdout.trim();
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr?.trim();
    throw new Error(stderr || (error instanceof Error ? error.message : String(error)));
  }
}

async function baseOf(projectPath: string): Promise<string> {
  const base = await readProjectBase(projectPath);
  if (!base) throw new Error("The project has no base branch (it is on a detached HEAD).");
  return base;
}

type Ending =
  | { readonly kind: "completed" | "closed"; readonly reason?: string }
  | { readonly kind: "not-started"; readonly reason: string };

/**
 * No subtask is running or waiting: each one is merged, skipped, or ended without a merge. Nothing
 * more starts until the workflow thread acts. A workflow with no subtask has nothing to finish.
 */
export function nothingLeftToRun(workflow: Pick<WorkflowRecord, "nodes">): boolean {
  return (
    workflow.nodes.length > 0 &&
    workflow.nodes.every((node) => node.status !== "waiting" && node.status !== "running")
  );
}

/**
 * The message that tells the workflow thread that no subtask is left to run. It states only what
 * the plan shows. Whether the epic's goal is met is for the thread and the user to judge.
 */
export function nothingLeftNotice(workflow: WorkflowRecord): string {
  const count = (status: WorkflowNode["status"]) =>
    workflow.nodes.filter((node) => node.status === status).length;
  const open = workflow.nodes.filter((node) => node.status === "failed").map((node) => node.taskId);
  return [
    `No subtask of the epic workflow for ${workflow.parentTask} is left to run: ${count("merged")} merged, ${count("skipped")} skipped${
      open.length > 0 ? `, ${open.length} ended without a merge (${open.join(", ")})` : ""
    }.`,
    ...(open.length > 0
      ? [
          "A subtask that ended without a merge is still open in the plan. Find out for each one whether its work is still wanted. When the user put it off and did not drop it, ask them. Skip it with update_epic_plan only when its work is not wanted.",
        ]
      : []),
    "This says nothing about the epic's goal. Read the epic's backlog task and check its goal and its acceptance criteria against what was merged.",
    "When the goal is met, finish the epic as your instructions say. When it is not, tell the user what is missing and which subtasks would close the gap, and leave this thread open.",
  ].join("\n");
}

/** The message that tells the workflow thread a subtask ended without a merge. */
export function endingNotice(
  workflow: WorkflowRecord,
  node: WorkflowNode,
  ending: Ending,
  decidesPlan: boolean,
): string {
  const how =
    ending.kind === "completed"
      ? "its lead completed it with nothing to merge"
      : ending.kind === "closed"
        ? "its lead closed it"
        : "its lead could not start";
  const dependents =
    workflow.nodes
      .filter((entry) => entry.status === "waiting" && entry.waitsOn.includes(node.taskId))
      .map((entry) => entry.taskId)
      .join(", ") || "none";
  const reason = ending.reason?.trim();
  return [
    `Subtask ${node.taskId} (${node.title}) of the epic workflow for ${workflow.parentTask} ended without a merge: ${how}.`,
    ...(reason ? [`Reason: ${reason}`] : []),
    ending.kind === "completed"
      ? `It counts as merged, so it no longer blocks: ${dependents}. No action is needed.`
      : `Waiting on it: ${dependents}. They stay blocked until you act.`,
    ...(ending.kind === "completed"
      ? []
      : [
          `${
            decidesPlan
              ? "Design and plan approval is set to Lead decides, so decide what to do. Then call update_epic_plan with lead_decisions.design (why, cost and impact)"
              : "Ask the user with ask_user what to do before you act. Then call update_epic_plan"
          }: satisfied counts it as done so the subtasks waiting on it may start, skip leaves it out of this run without counting it as done and also unblocks them, and drop and edges change the rest of the plan.`,
        ]),
  ].join("\n");
}

export function createWorkflowOwner(
  host: WorkflowOwnerHost,
  options: { readonly fetchTimeoutMs?: number } = {},
) {
  let chain: Promise<void> = Promise.resolve();
  const seenWithNothingLeft = new Set<string>();
  const find = (id: string) => host.workflows().find((workflow) => workflow.id === id);
  const patch = (id: string, taskId: string, change: Partial<WorkflowNode>) =>
    host.saveWorkflows(
      host.workflows().map((workflow) =>
        workflow.id !== id
          ? workflow
          : {
              ...workflow,
              nodes: workflow.nodes.map((node) =>
                node.taskId === taskId ? { ...node, ...change } : node,
              ),
            },
      ),
    );

  let sends: Promise<void> = Promise.resolve();
  /** Every message to a workflow thread goes one at a time. */
  function send(ref: SessionRef, text: string, sender: WorkflowSender): Promise<void> {
    const next = sends.then(() => host.deliver(ref, text, sender).then(() => undefined));
    sends = next.catch(() => undefined);
    return next;
  }
  const relayed = new Set<string>();
  /** Set once the cards that were open when the app stopped are shown again. */
  let restoredShown = false;
  /** Question ids whose answer is on its way to the lead or was taken. */
  const answering = new Set<string>();
  /** Leads started but not yet saved: they get their link only once the brief is queued. */
  const starting = new Map<string, NonNullable<WorkflowNode["lead"]>>();
  const withStarting = (workflow: WorkflowRecord): WorkflowRecord => ({
    ...workflow,
    nodes: workflow.nodes.map((node) => {
      const lead = node.lead ?? starting.get(`${workflow.id}:${node.taskId}`);
      return lead ? { ...node, lead } : node;
    }),
  });
  const leadRef = (node: WorkflowNode): SessionRef | undefined =>
    node.lead && { workspaceId: node.lead.workspaceId, sessionId: node.lead.sessionId };
  const threadOf = (workflow: WorkflowRecord): SessionRef => ({
    workspaceId: workflow.workspaceId,
    sessionId: workflow.sessionId,
  });

  /** Sends each open card that goes to an entry point's agent to that entry point, once. */
  async function relayQuestions(): Promise<void> {
    for (const owner of host.openDialogThreads()) {
      for (const dialog of host.pendingDialogs(owner)) {
        if (dialog.kind !== "select" && dialog.kind !== "confirm") continue;
        if (relayed.has(dialog.requestId)) continue;
        // A card shown again after a launch waits until every such card is back.
        if (dialog.restored === true && !restoredShown) continue;
        const route = host.cardRoute(owner, dialog);
        if (!route?.toAgent) continue;
        // Its entry point shows its own card about it again: the user answers that one.
        if (dialog.restored === true && putCardFor(route.entry, dialog.requestId)) {
          relayed.add(dialog.requestId);
          continue;
        }
        const saved = host
          .workflows()
          .find(
            (entry) =>
              entry.workspaceId === route.entry.workspaceId &&
              entry.sessionId === route.entry.sessionId,
          );
        const workflow = saved && withStarting(saved);
        const node = route.subtask
          ? workflow?.nodes.find((entry) => entry.taskId === route.subtask?.taskId)
          : undefined;
        if (route.subtask && !(workflow && node)) continue;
        relayed.add(dialog.requestId);
        try {
          const text = route.from
            ? subThreadCardNotice(route, dialog, workflow?.parentTask)
            : workflow && node
              ? dialog.kind === "select"
                ? questionNotice(workflow, node, dialog, route.agentDecides)
                : cardNotice(workflow, node, dialog, route.agentDecides)
              : undefined;
          if (text === undefined) continue;
          await send(route.entry, text, {
            appSender:
              workflow && node
                ? { kind: "workflow", parentTask: workflow.parentTask, subtask: node.taskId }
                : { kind: "pi-gui" },
            thread: owner,
          });
        } catch (error) {
          relayed.delete(dialog.requestId);
          console.error("[workflows] could not relay a card", error);
        }
      }
    }
  }

  /**
   * Every card shown again after the app stopped is back. Such a card is sent to its entry point
   * only now, and only when that thread shows no card of its own about it.
   */
  async function restoredCardsShown(): Promise<void> {
    restoredShown = true;
    await relayQuestions();
  }

  type FoundCard = { owner: SessionRef; dialog: SessionExtensionDialogRecord; route: CardRoute };
  /** The open card with this id that goes to the caller, as its entry point. */
  function cardFor(caller: SessionRef, questionId: string): FoundCard | undefined {
    for (const owner of host.openDialogThreads()) {
      const dialog = host.pendingDialogs(owner).find((entry) => entry.requestId === questionId);
      const route = dialog && host.cardRoute(owner, dialog);
      if (
        dialog &&
        route &&
        route.entry.workspaceId === caller.workspaceId &&
        route.entry.sessionId === caller.sessionId
      )
        return { owner, dialog, route };
    }
    return undefined;
  }
  const noCard = (questionId: string, nothing: string) =>
    `No open card sent to this thread has the id ${questionId}. Use the question id from the message. ${nothing}`;

  type PutCard = Extract<SessionExtensionDialogRecord, { kind: "select" }> & {
    readonly passOn: { readonly card: string; readonly answers: readonly string[] };
  };
  /** The open cards the thread's agent wrote for the user about cards sent to it. */
  const putCardsOf = (entry: SessionRef): PutCard[] =>
    host
      .pendingDialogs(entry)
      .flatMap((dialog) => (dialog.kind === "select" && dialog.passOn ? [dialog as PutCard] : []));
  const putCardFor = (entry: SessionRef, questionId: string) =>
    putCardsOf(entry).find((card) => card.passOn.card === questionId);
  /** The ids of the cards whose card for the user was closed by the user with no pick. */
  const closedByUser = new Set<string>();
  /** The ids of the cards for the user that pi-gui closes itself, which tells nobody. */
  const closing = new Set<string>();

  /** Checks a card an agent wants to put to the user and names what to show. Nothing is shown here. */
  function putQuestion(caller: SessionRef, input: UserQuestion): PutResult {
    const nothing = "Nothing was shown.";
    const refuse = (reason: string): PutResult => ({ put: false, reason: `${reason} ${nothing}` });
    const found = cardFor(caller, input.questionId);
    if (!found) return { put: false, reason: noCard(input.questionId, nothing) };
    const { owner, dialog, route } = found;
    if (!route.toAgent || (dialog.kind !== "select" && dialog.kind !== "confirm"))
      return refuse("The user sees this card in this thread already and answers it there.");
    if (answering.has(input.questionId))
      return refuse("This question already has an answer on its way to its thread.");
    if (putCardFor(caller, input.questionId))
      return refuse("Your card about this question is still open. The user has not answered it.");
    const type = cardDecisionType(dialog);
    const label = DECISION_LABELS[type];
    const askReason = oneLine(input.askReason ?? "");
    if (route.agentDecides && !askReason)
      return refuse(
        `${label} is set to Lead decides for this thread, so you decide: answer with answer_subtask_question, decided_by workflow. Only when the answer is the user's own to give, call this tool again with ask_reason.`,
      );
    const options = input.options.map((option) => ({
      label: option.label.trim(),
      answer: option.answer.trim(),
    }));
    if (options.length < 2 || options.length > 4) return refuse("Give 2 to 4 options.");
    if (options.some((option) => !option.label || !option.answer))
      return refuse("Every option needs a label and an answer.");
    if (new Set(options.map((option) => option.label.toLowerCase())).size !== options.length)
      return refuse("Two options have the same label. Give different options.");
    if (
      dialog.kind === "confirm" &&
      options.some((option) => option.answer !== "Confirm" && option.answer !== "Decline")
    )
      return refuse(
        'This is a confirmation card. The answer of each option is "Confirm" or "Decline".',
      );
    if (!input.question.trim() || !input.context.trim())
      return refuse("Give the question and the context.");
    const workflow = host
      .workflows()
      .find(
        (entry) => entry.workspaceId === caller.workspaceId && entry.sessionId === caller.sessionId,
      );
    const where = askerOf(route, workflow?.parentTask);
    const title = userCardTitle(
      { ...input, options },
      { where, heading: splitQuestionTitle(dialog.title).heading },
      route.agentDecides ? { label, reason: askReason } : undefined,
    );
    return {
      put: true,
      title,
      labels: options.map((option) => option.label),
      decisionType: type,
      where,
      ...(route.subtask ? { subtask: route.subtask } : {}),
      ...(route.from ? { from: route.from } : {}),
      aboutThread: [owner.workspaceId, owner.sessionId],
      passOn: { card: input.questionId, answers: options.map((option) => option.answer) },
    };
  }

  /**
   * Takes the user's answer to a card an agent wrote. The answer of a picked option goes to the
   * card it is about, as it is. With no pick the agent is told, so that it acts on the user's reply.
   */
  async function settleUserCard(
    entry: SessionRef,
    card: Pick<PutCard, "requestId" | "options" | "passOn">,
    pick: string | undefined,
  ): Promise<void> {
    if (closing.delete(card.requestId)) return;
    const questionId = card.passOn.card;
    const tell = (text: string) =>
      send(entry, text, { appSender: { kind: "pi-gui" } }).catch((error: unknown) =>
        console.error("[workflows] could not tell a thread about its card", error),
      );
    const answer = pick === undefined ? undefined : card.passOn.answers[card.options.indexOf(pick)];
    if (answer === undefined) {
      closedByUser.add(questionId);
      await tell(
        `The user closed your card about question ${questionId} without a pick. When they replied in text, their message is in this thread: answer what they asked from what you know. Then pass their decision on with answer_subtask_question, decided_by user, or put the question to them again with ${PUT_QUESTION_TOOL}. When their reply means one of the answers the card takes, give that answer exactly as the card writes it. Otherwise give their words.`,
      );
      return;
    }
    const result = await answerQuestion(
      entry,
      questionId,
      answer,
      { decidedBy: "user", reason: `The user picked "${pick}".` },
      true,
    );
    if (!result.answered) {
      await tell(
        `The user picked "${pick}" on your card about question ${questionId}, but the answer did not reach its thread. ${result.reason}`,
      );
      return;
    }
    await host
      .appendNote(entry, {
        customType: "workflow-answer",
        text: answerRecord(result, answer, "The user picked it on your card."),
      })
      .catch((error: unknown) => console.error("[workflows] could not note an answer", error));
  }

  /** Closes each card an agent wrote for the user whose own card is no longer open. */
  async function closeStaleUserCards(): Promise<void> {
    for (const entry of host.openDialogThreads()) {
      for (const card of putCardsOf(entry)) {
        // A card shown again after a restart may come back before the card it is about.
        if (card.restored === true || cardFor(entry, card.passOn.card)) continue;
        closing.add(card.requestId);
        await host
          .respond(entry, { requestId: card.requestId, cancelled: true })
          .catch((error: unknown) => {
            closing.delete(card.requestId);
            console.error("[workflows] could not close a card", error);
          });
      }
    }
  }

  async function answerQuestion(
    caller: SessionRef,
    questionId: string,
    answer: string,
    decision?: AnswerDecision,
    /** The user picked this answer on a card the caller wrote. */
    picked = false,
  ): Promise<AnswerResult> {
    const nothing = "Nothing was answered.";
    const found = cardFor(caller, questionId);
    if (!found) return { answered: false, reason: noCard(questionId, nothing) };
    const { owner, dialog, route } = found;
    if (!route.toAgent || (dialog.kind !== "select" && dialog.kind !== "confirm"))
      return {
        answered: false,
        reason: `This card waits for the user, not for you. The user answers it in this thread. ${nothing}`,
      };
    if (!route.agentDecides && !picked) {
      const label = DECISION_LABELS[cardDecisionType(dialog)];
      const open = putCardFor(caller, questionId);
      if (decision?.decidedBy !== "user" || (!open && !closedByUser.has(questionId)))
        return {
          answered: false,
          reason: `${label} is set to Ask me for this thread, so the user decides. Put the question to the user with ${PUT_QUESTION_TOOL} first. ${nothing}`,
        };
      if (open)
        return {
          answered: false,
          reason: `Your card about this question is still open: the user has not answered it. Their pick is passed on without you. ${nothing}`,
        };
    }
    const card: RelayedCard = dialog;
    if (card.kind === "confirm" && answer !== "Confirm" && answer !== "Decline")
      return {
        answered: false,
        reason:
          'This is a confirmation card. The answer is "Confirm" or "Decline". Nothing was answered.',
      };
    if (decision?.decidedBy === "workflow") {
      const missing = (["reason", "cost", "impact"] as const).filter(
        (field) => !decision[field]?.trim(),
      );
      if (missing.length > 0)
        return {
          answered: false,
          reason: `Your own decision needs a reason, a cost and an impact. Missing: ${missing.join(", ")}. Nothing was answered.`,
        };
    }
    if (answering.has(questionId))
      return {
        answered: false,
        reason: "This question already has an answer on its way to the lead. Nothing was answered.",
      };
    answering.add(questionId);
    try {
      // The mark follows what main saw of the user, not the agent's claim.
      const usersAnswer =
        picked || (closedByUser.has(questionId) && decision?.decidedBy === "user");
      await host.respond(
        owner,
        card.kind === "select"
          ? {
              requestId: questionId,
              value: answer,
              ...(usersAnswer ? {} : { byAgent: true as const }),
            }
          : { requestId: questionId, confirmed: answer === "Confirm" },
      );
    } catch (error) {
      answering.delete(questionId);
      const message = error instanceof Error ? error.message : String(error);
      return {
        answered: false,
        reason: `The lead did not take the answer: ${message}. Nothing was answered. Try again.`,
      };
    }
    closedByUser.delete(questionId);
    const heading = splitQuestionTitle(card.title).heading;
    const type = cardDecisionType(card);
    const runsWorkflow = host
      .workflows()
      .some(
        (entry) => entry.workspaceId === caller.workspaceId && entry.sessionId === caller.sessionId,
      );
    let entry: DecisionEntryMessage | undefined;
    if (decision?.decidedBy === "workflow") {
      const base =
        card.kind === "select"
          ? `Picked "${answer}" on "${heading}"`
          : `${answer === "Confirm" ? "Approved" : "Declined"}: ${heading}`;
      entry = decisionEntryMessage(
        type,
        runsWorkflow ? "workflow-lead" : "lead",
        route.from ? `${base} from the ${route.from} thread` : base,
        {
          why: decision.reason.trim(),
          cost: decision.cost!.trim(),
          impact: decision.impact!.trim(),
        },
        route.subtask,
      );
      await host
        .appendNote(owner, {
          customType: entry.customType,
          text: entry.content,
          details: entry.details,
        })
        .catch((error: unknown) => console.error("[workflows] could not note a decision", error));
    } else if (decision) {
      await host
        .appendNote(owner, {
          customType: "workflow-answer",
          text: `Decided by the user, passed on by the ${runsWorkflow ? "workflow thread" : "task lead"}: ${answer}`,
        })
        .catch((error: unknown) => console.error("[workflows] could not note an answer", error));
    }
    return {
      answered: true,
      ...(route.subtask ? { taskId: route.subtask.taskId, title: route.subtask.title } : {}),
      ...(route.from ? { from: route.from } : {}),
      question: heading,
      ...(entry ? { entry } : {}),
    };
  }

  /** Sends the workflow thread a notice and returns once the thread has it, not when its run ends. */
  async function tell(id: string, taskId: string, ending: Ending): Promise<void> {
    const workflow = find(id);
    const node = workflow?.nodes.find((entry) => entry.taskId === taskId);
    if (!workflow || !node) return;
    try {
      const lead = leadRef(node);
      const thread = threadOf(workflow);
      const text = endingNotice(workflow, node, ending, host.decidesPlanChanges(thread));
      await send(thread, text, {
        appSender: { kind: "workflow", parentTask: workflow.parentTask, subtask: node.taskId },
        ...(lead ? { thread: lead } : {}),
      });
    } catch (error) {
      console.error("[workflows] could not tell the workflow thread", error);
    }
  }

  function briefText(workflow: WorkflowRecord, node: WorkflowNode): string {
    const title = host.threadTitle({
      workspaceId: workflow.workspaceId,
      sessionId: workflow.sessionId,
    });
    return `Work on backlog task ${node.taskId}: ${node.title}. It is a subtask of ${workflow.parentTask}, run by the epic workflow in the thread "${title}". The backlog task is your requirement; read it with task_view. Pass backlog_task ${node.taskId} to set_stage.`;
  }

  async function refreshResults(id: string): Promise<void> {
    // Each node is read again, as a plan change can be saved while the pass awaits.
    for (const taskId of (find(id)?.nodes ?? []).map((entry) => entry.taskId)) {
      const node = find(id)?.nodes.find((entry) => entry.taskId === taskId);
      if (!node) continue;
      if (node.status === "running" && !node.lead) {
        // Ticks are serial, so a running node with no lead was cut off by a restart.
        const error = `The app stopped while starting this lead. A worktree for ${node.taskId} may be left in the project. Remove it, or start the task by hand.`;
        await patch(id, node.taskId, { status: "failed", error });
        await tell(id, node.taskId, { kind: "not-started", reason: error });
        continue;
      }
      if ((node.status !== "running" && node.status !== "failed") || !node.lead) continue;
      const state = readState(node.lead.path);
      const status = subtaskResult(node.status, state);
      if (status === node.status) continue;
      await patch(id, node.taskId, status === "merged" ? { status, error: undefined } : { status });
      if (status === "failed")
        await tell(id, node.taskId, { kind: "closed", reason: state?.reason });
      else if (state?.outcome === "completed")
        await tell(id, node.taskId, { kind: "completed", reason: state.reason });
    }
  }

  /** Archives the lead of a subtask whose task is done, whatever the outcome, with its workers, once it is idle. */
  async function archiveFinishedLeads(id: string): Promise<void> {
    // Each node is read again, as a plan change can be saved while the pass awaits.
    for (const taskId of (find(id)?.nodes ?? []).map((entry) => entry.taskId)) {
      const node = find(id)?.nodes.find((entry) => entry.taskId === taskId);
      if (!node) continue;
      if ((node.status !== "merged" && node.status !== "failed") || !node.lead || node.leadArchived)
        continue;
      const state = readState(node.lead.path);
      if (state?.stage !== "done") continue;
      const lead = leadRef(node)!;
      if (host.isRunning(lead) || host.isArchiving(lead)) continue;
      try {
        if (!host.isArchived(lead) && !(await host.archiveLead(lead))) continue;
        await patch(id, node.taskId, { leadArchived: true });
      } catch (error) {
        console.error("[workflows] could not archive a finished lead", error);
      }
    }
  }

  async function startLeads(id: string): Promise<void> {
    // One start per pass of the loop, so each start sees the results and the archive state left by the one before.
    for (;;) {
      const workflow = find(id);
      const projectPath = workflow && host.workspacePath(workflow.projectWorkspaceId);
      if (!workflow || !projectPath) return;
      const workflowRef = { workspaceId: workflow.workspaceId, sessionId: workflow.sessionId };
      const taskId = nextStarts(
        workflow,
        host.isArchived(workflowRef) || host.isArchiving(workflowRef) || host.isPaused(workflowRef),
      )[0];
      const node = workflow.nodes.find((entry) => entry.taskId === taskId);
      if (!node) return;
      // Saved before the worktree exists, so a restart never starts a second lead.
      await patch(id, node.taskId, { status: "running" });
      try {
        const base = await baseOf(projectPath);
        await fetchBase(projectPath, base, options.fetchTimeoutMs);
        // The saves and the fetch above are awaits; the workflow may have been archived or paused during them.
        if (
          host.isArchived(workflowRef) ||
          host.isArchiving(workflowRef) ||
          host.isPaused(workflowRef)
        ) {
          await patch(id, node.taskId, { status: "waiting" });
          return;
        }
        const lead = await host.startLead({
          projectWorkspaceId: workflow.projectWorkspaceId,
          title: `${node.taskId} ${node.title}`,
          startPoint: `origin/${base}`,
          workflowSessionId: workflow.sessionId,
        });
        // The workflow was archived while the lead was being created: close the lead, which removes its worktree.
        if (host.isArchived(workflowRef) || host.isArchiving(workflowRef)) {
          await host.archiveLead(lead.ref, { wait: true });
          await patch(id, node.taskId, { status: "waiting" });
          return;
        }
        const link = { lead: { ...lead.ref, path: lead.path } };
        const key = `${id}:${node.taskId}`;
        starting.set(key, link.lead);
        host.publishWorkflows();
        try {
          try {
            await host.deliver(lead.ref, briefText(workflow, node), {
              appSender: { kind: "workflow", parentTask: workflow.parentTask },
              thread: threadOf(workflow),
            });
          } catch (error) {
            const reason = `The lead thread started but could not get its task: ${error instanceof Error ? error.message : String(error)}`;
            await patch(id, node.taskId, { ...link, status: "failed", error: reason });
            await tell(id, node.taskId, { kind: "not-started", reason });
            continue;
          }
          await patch(id, node.taskId, link);
        } finally {
          starting.delete(key);
          host.publishWorkflows();
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await patch(id, node.taskId, { status: "failed", error: message });
        await tell(id, node.taskId, { kind: "not-started", reason: message });
      }
    }
  }

  /** Posts each saved decision entry, and forgets it once the thread's session has it. */
  async function postDecisions(workflowId: string): Promise<void> {
    const workflow = find(workflowId);
    if (!workflow) return;
    const thread = threadOf(workflow);
    if (host.isArchived(thread) || !workflow.unpostedDecisions?.length) return;
    // The records can be ahead of the file: a write may be pending or may have failed.
    await host.saveWorkflows(host.workflows());
    for (const { id, entry } of workflow.unpostedDecisions) {
      try {
        const posted = await host.appendNoteOnce(thread, id, {
          customType: entry.customType,
          text: entry.content,
          details: entry.details,
        });
        if (posted) await forgetDecision(workflowId, id);
      } catch (error) {
        console.error("[workflows] could not post a decision", error);
      }
    }
  }

  const forgetDecision = (workflowId: string, id: string) =>
    host.saveWorkflows(
      host.workflows().map((workflow) => {
        if (workflow.id !== workflowId) return workflow;
        const { unpostedDecisions = [], ...rest } = workflow;
        const left = unpostedDecisions.filter((decision) => decision.id !== id);
        return left.length ? { ...rest, unpostedDecisions: left } : rest;
      }),
    );

  /**
   * Tells the workflow thread, once, that no subtask is running or waiting. A plan change that
   * brings a subtask back makes the next such moment count again. A thread that is archived or
   * already done is not told.
   */
  async function tellNothingLeft(id: string): Promise<void> {
    const workflow = find(id);
    if (!workflow) return;
    const mark = (told: boolean) =>
      host.saveWorkflows(
        host.workflows().map((entry) => {
          if (entry.id !== id) return entry;
          const { toldNothingLeft: _told, ...rest } = entry;
          return told ? { ...rest, toldNothingLeft: true } : rest;
        }),
      );
    if (!nothingLeftToRun(workflow)) {
      seenWithNothingLeft.delete(id);
      if (workflow.toldNothingLeft) await mark(false);
      return;
    }
    if (workflow.toldNothingLeft) return;
    const thread = threadOf(workflow);
    if (host.isArchived(thread) || host.isArchiving(thread)) return;
    // A subtask that ended without a merge has its own message, and the thread may bring it back
    // in answer. So this message waits one pass, and for an idle thread: it must not cross that turn.
    const seen = seenWithNothingLeft.has(id);
    seenWithNothingLeft.add(id);
    if (!seen && workflow.nodes.some((node) => node.status === "failed")) return;
    if (host.isRunning(thread)) return;
    const path = host.workspacePath(workflow.workspaceId);
    const ended = path !== undefined && readState(path)?.stage === "done";
    // Saved first: a stop of the app between the two steps must not send the message twice.
    await mark(true);
    if (ended) return;
    await send(thread, nothingLeftNotice(workflow), {
      appSender: { kind: "workflow", parentTask: workflow.parentTask },
    });
  }

  async function tickOnce(): Promise<void> {
    for (const { id } of host.workflows()) {
      await postDecisions(id).catch((error: unknown) =>
        console.error("[workflows] could not save a decision", error),
      );
      await refreshResults(id);
      await archiveFinishedLeads(id);
      await startLeads(id);
      await tellNothingLeft(id).catch((error: unknown) =>
        console.error("[workflows] could not tell a workflow thread that nothing is left", error),
      );
    }
    await relayQuestions();
    await closeStaleUserCards();
  }

  const hasWorkflow = (ref: SessionRef) =>
    host
      .workflows()
      .some((entry) => entry.workspaceId === ref.workspaceId && entry.sessionId === ref.sessionId);

  return {
    /** The workflows as the window sees them, with the leads that are still starting. */
    views: (): WorkflowView[] =>
      host.workflows().map((workflow) => workflowView(withStarting(workflow))),
    /** Runs one pass over every workflow; passes never overlap. */
    tick(): Promise<void> {
      const pass = chain.then(tickOnce);
      chain = pass.catch((error: unknown) => console.error("[workflows] tick failed", error));
      return pass;
    },
    /** Saves a new workflow unless its thread has one. Check and save share one synchronous step. */
    addWorkflow(workflow: WorkflowRecord): Promise<boolean> {
      if (hasWorkflow(workflow)) return Promise.resolve(false);
      return host.saveWorkflows([...host.workflows(), workflow]).then(() => true);
    },
    hasWorkflow,
    relayQuestions,
    restoredCardsShown,
    closeStaleUserCards,
    putQuestion,
    settleUserCard,
    answerQuestion: (
      caller: SessionRef,
      questionId: string,
      answer: string,
      decision?: AnswerDecision,
    ) => answerQuestion(caller, questionId, answer, decision),
    /** Checks and saves the change in one synchronous step, against the workflow as it is now. */
    changeWorkflow(ref: SessionRef, change: PlanChange): Promise<PlanChangeResult> {
      const workflow = host
        .workflows()
        .find(
          (entry) => entry.workspaceId === ref.workspaceId && entry.sessionId === ref.sessionId,
        );
      if (!workflow)
        return Promise.resolve({ saved: false, reason: "This thread runs no workflow." });
      // The switch may have changed since the tool read it.
      if (change.decision && !host.decidesPlanChanges(ref))
        return Promise.resolve({
          saved: false,
          reason:
            "Design and plan approval is no longer set to Lead decides, so the user must approve this change on a card: call update_epic_plan again.",
        });
      const unchanged =
        workflow.nodes.length === Object.keys(change.seen).length &&
        workflow.nodes.every((node) => change.seen[node.taskId] === node.status);
      if (!unchanged)
        return Promise.resolve({
          saved: false,
          reason: "A subtask's status changed meanwhile.",
        });
      const nodes = changePlan(workflow.nodes, change);
      if (typeof nodes === "string") return Promise.resolve({ saved: false, reason: nodes });
      const next = nextMilestones(workflow.nodes, nodes, workflow.milestones, change.milestones);
      if (typeof next === "string") return Promise.resolve({ saved: false, reason: next });
      if (planShape(nodes, next.milestones) !== change.shown)
        return Promise.resolve({
          saved: false,
          reason: "The plan changed meanwhile.",
        });
      const { milestones: _old, ...rest } = workflow;
      const unposted = change.decision && [
        ...(workflow.unpostedDecisions ?? []),
        { id: randomUUID(), entry: change.decision },
      ];
      const changed = {
        ...rest,
        nodes,
        ...next,
        ...(unposted ? { unpostedDecisions: unposted } : {}),
      };
      return host
        .saveWorkflows(host.workflows().map((entry) => (entry === workflow ? changed : entry)))
        .then(() => {
          if (change.decision)
            postDecisions(workflow.id).catch((error: unknown) =>
              console.error("[workflows] could not post a decision", error),
            );
          return { saved: true as const };
        });
    },
  };
}
