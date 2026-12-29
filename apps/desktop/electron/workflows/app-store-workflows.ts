import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import {
  questionOf,
  type AppSender,
  type HostUiResponse,
  type QuestionRecordOutcome,
  type QuestionRecordWrite,
  type SessionRef,
} from "@pi-gui/session-driver";
import type { SessionExtensionDialogRecord } from "../../contracts/desktop-state";
import { isQuestionDialog, splitQuestionTitle } from "../../contracts/question-dialogs";
import { decisionEntryMessage, type DecisionEntryMessage } from "../../contracts/lead-decisions";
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
  /** Archives the thread and every thread it started, as the sidebar's Archive does. */
  archiveLead(ref: SessionRef): Promise<void>;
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
  /** Writes one half of a question's record into a thread's session. */
  appendQuestionRecord(ref: SessionRef, write: QuestionRecordWrite): Promise<void>;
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

type RelayedCard = Extract<SessionExtensionDialogRecord, { kind: "select" | "confirm" }>;

/** The message that sends a lead's confirmation card to the workflow thread. */
export function cardNotice(
  workflow: WorkflowRecord,
  node: WorkflowNode,
  dialog: Extract<SessionExtensionDialogRecord, { kind: "confirm" }>,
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
    "Answer it with answer_subtask_question, decided_by workflow, with a reason, a cost and an impact. The answer is Confirm or Decline.",
  ].join("\n");
}

/** The message that sends a lead's choice card to the workflow thread. */
export function questionNotice(
  workflow: WorkflowRecord,
  node: WorkflowNode,
  dialog: Extract<SessionExtensionDialogRecord, { kind: "select" }>,
): string {
  const { heading, context } = splitQuestionTitle(dialog.title);
  return [
    `Question: ${heading}`,
    `Subtask ${node.taskId} (${node.title}) of the epic workflow for ${workflow.parentTask} ${dialog.askUser === true ? "asks this with ask_user" : "shows this card"}. Its lead waits for the answer.`,
    ...(context ? ["Context:", context] : []),
    `Options: ${dialog.options.join(" | ")}`,
    `Question id: ${dialog.requestId}`,
    "Answer it with answer_subtask_question, decided_by workflow, with a reason, a cost and an impact. The answer can be one of the options or your own text.",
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
  const where = route.subtask
    ? `subtask ${route.subtask.taskId} (${route.subtask.title}) of the epic workflow for ${parentTask}`
    : "this task";
  return [
    `Card: ${split.heading}`,
    `The ${route.from} thread of ${where} shows this card. It waits for the answer.`,
    ...(context
      ? ["Context:", context.length > 1500 ? `${context.slice(0, 1500)} ...` : context]
      : []),
    dialog.kind === "select"
      ? `Options: ${dialog.options.join(" | ")}`
      : "Answers: Confirm | Decline",
    `Question id: ${dialog.requestId}`,
    route.entryAsksUser
      ? "Answer it with answer_subtask_question. Decide yourself only when what you know makes the answer clear: decided_by workflow, with a reason, a cost and an impact. Otherwise ask the user with ask_user first, then pass on their answer with decided_by user."
      : "Answer it with answer_subtask_question, decided_by workflow, with a reason, a cost and an impact. Other questions is set to Lead decides for this thread, so you decide. When what you know does not make the answer clear, pick the answer that can be undone. Only when the answer is the user's own to give, ask them first with ask_user and ask_reason, then pass on their answer with decided_by user.",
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
        // A card shown again after a launch was relayed before the app stopped.
        if (dialog.restored === true) continue;
        const route = host.cardRoute(owner, dialog);
        if (!route?.toAgent) continue;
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
                ? questionNotice(workflow, node, dialog)
                : cardNotice(workflow, node, dialog)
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

  const mirrored = new Map<string, SessionRef>();
  const outcomeMirrored = new Set<string>();
  let mirrors: Promise<void> = Promise.resolve();
  /** Every mirror write goes in call order, so an outcome never overtakes its question. */
  function mirror(ref: SessionRef, write: QuestionRecordWrite): Promise<void> {
    const next = mirrors.then(() => host.appendQuestionRecord(ref, write));
    mirrors = next.catch(() => undefined);
    return next;
  }

  /** Records each open choice or confirmation meant for the user in its entry point, once. */
  async function mirrorQuestions(): Promise<void> {
    const writes: Promise<void>[] = [];
    for (const owner of host.openDialogThreads()) {
      for (const dialog of host.pendingDialogs(owner)) {
        if (!isQuestionDialog(dialog) || mirrored.has(dialog.requestId)) continue;
        const route = host.cardRoute(owner, dialog);
        if (!route || route.toAgent) continue;
        const question = questionOf(dialog);
        if (!question) continue;
        mirrored.set(dialog.requestId, route.entry);
        // Its question half was recorded before the app stopped; only the outcome is owed.
        if ("restored" in dialog && dialog.restored === true) continue;
        writes.push(
          mirror(route.entry, {
            requestId: dialog.requestId,
            question,
            ...(route.subtask ? { subtask: route.subtask } : {}),
            ...(route.from ? { from: route.from } : {}),
          }).catch((error: unknown) => {
            mirrored.delete(dialog.requestId);
            console.error("[workflows] could not record a card", error);
          }),
        );
      }
    }
    await Promise.all(writes);
  }

  /** Records how a mirrored question ended in its entry point. */
  function mirrorOutcome(requestId: string, outcome: QuestionRecordOutcome): Promise<void> {
    const thread = mirrored.get(requestId);
    if (!thread || outcomeMirrored.has(requestId)) return Promise.resolve();
    outcomeMirrored.add(requestId);
    return mirror(thread, { requestId, outcome });
  }

  async function answerQuestion(
    caller: SessionRef,
    questionId: string,
    answer: string,
    decision?: AnswerDecision,
  ): Promise<AnswerResult> {
    let found:
      { owner: SessionRef; dialog: SessionExtensionDialogRecord; route: CardRoute } | undefined;
    for (const owner of host.openDialogThreads()) {
      const dialog = host.pendingDialogs(owner).find((entry) => entry.requestId === questionId);
      const route = dialog && host.cardRoute(owner, dialog);
      if (
        dialog &&
        route &&
        route.entry.workspaceId === caller.workspaceId &&
        route.entry.sessionId === caller.sessionId
      ) {
        found = { owner, dialog, route };
        break;
      }
    }
    if (!found)
      return {
        answered: false,
        reason: `No open card sent to this thread has the id ${questionId}. Use the question id from the message. Nothing was answered.`,
      };
    const { owner, dialog, route } = found;
    if (!route.toAgent || (dialog.kind !== "select" && dialog.kind !== "confirm"))
      return {
        answered: false,
        reason:
          "This card waits for the user, not for you. The user answers it in this thread. Nothing was answered.",
      };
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
      await host.respond(
        owner,
        card.kind === "select"
          ? { requestId: questionId, value: answer }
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
        if (!host.isArchived(lead)) await host.archiveLead(lead);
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
          await host.archiveLead(lead.ref);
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

  async function tickOnce(): Promise<void> {
    for (const { id } of host.workflows()) {
      await postDecisions(id).catch((error: unknown) =>
        console.error("[workflows] could not save a decision", error),
      );
      await refreshResults(id);
      await archiveFinishedLeads(id);
      await startLeads(id);
    }
    await relayQuestions();
    await mirrorQuestions();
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
    mirrorQuestions,
    mirrorOutcome,
    answerQuestion,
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
