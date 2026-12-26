import { execFile } from "node:child_process";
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
import { isWorkflowQuestion } from "../../contracts/workflow-cards";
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
  /** Ends the runs of the lead and every thread below it, as Stop on a top-level thread does for the threads below it. Archives and deletes nothing. */
  stopLeadTree(ref: SessionRef): Promise<void>;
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
  /** Writes one half of a question's record into a thread's session. */
  appendQuestionRecord(ref: SessionRef, write: QuestionRecordWrite): Promise<void>;
  /** Answers a thread's open card, as the user's click does. */
  respond(ref: SessionRef, response: HostUiResponse): Promise<void>;
}

export type AnswerResult =
  | {
      readonly answered: true;
      readonly taskId: string;
      readonly title: string;
      readonly question: string;
    }
  | { readonly answered: false; readonly reason: string };

/** The message that sends a lead's ask_user question to the workflow thread. */
export function questionNotice(
  workflow: WorkflowRecord,
  node: WorkflowNode,
  dialog: Extract<SessionExtensionDialogRecord, { kind: "select" }>,
): string {
  const { heading, context } = splitQuestionTitle(dialog.title);
  return [
    `Question: ${heading}`,
    `Subtask ${node.taskId} (${node.title}) of the epic workflow for ${workflow.parentTask} asks this with ask_user. Its lead waits for the answer.`,
    ...(context ? ["Context:", context] : []),
    `Options: ${dialog.options.join(" | ")}`,
    `Question id: ${dialog.requestId}`,
    "Answer it with answer_subtask_question when the epic and what you know make the answer clear. Otherwise ask the user with ask_user first, then pass on their answer with answer_subtask_question. The answer can be one of the options or your own text.",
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
export function endingNotice(workflow: WorkflowRecord, node: WorkflowNode, ending: Ending): string {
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
          "Ask the user with ask_user what to do before you act. Then call update_epic_plan: retry gives it a fresh lead, satisfied counts it as done so the subtasks waiting on it may start, and drop and edges change the rest of the plan.",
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

  /** Sends each open ask_user question of a lead to its workflow thread, once. */
  async function relayQuestions(): Promise<void> {
    for (const saved of host.workflows()) {
      const workflow = withStarting(saved);
      for (const node of workflow.nodes) {
        const lead = leadRef(node);
        if (!lead) continue;
        for (const dialog of host.pendingDialogs(lead)) {
          if (!isWorkflowQuestion(dialog) || dialog.kind !== "select") continue;
          if (relayed.has(dialog.requestId)) continue;
          relayed.add(dialog.requestId);
          try {
            await send(threadOf(workflow), questionNotice(workflow, node, dialog), {
              appSender: {
                kind: "workflow",
                parentTask: workflow.parentTask,
                subtask: node.taskId,
              },
              thread: lead,
            });
          } catch (error) {
            relayed.delete(dialog.requestId);
            console.error("[workflows] could not relay a lead's question", error);
          }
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

  /** Records each open lead question meant for the user in its workflow thread, once. */
  async function mirrorLeadQuestions(): Promise<void> {
    const writes: Promise<void>[] = [];
    for (const saved of host.workflows()) {
      const workflow = withStarting(saved);
      for (const node of workflow.nodes) {
        const lead = leadRef(node);
        if (!lead) continue;
        for (const dialog of host.pendingDialogs(lead)) {
          if (!isQuestionDialog(dialog) || isWorkflowQuestion(dialog)) continue;
          if (mirrored.has(dialog.requestId)) continue;
          const question = questionOf(dialog);
          if (!question) continue;
          const thread = threadOf(workflow);
          mirrored.set(dialog.requestId, thread);
          writes.push(
            mirror(thread, {
              requestId: dialog.requestId,
              question,
              subtask: { taskId: node.taskId, title: node.title },
            }).catch((error: unknown) => {
              mirrored.delete(dialog.requestId);
              console.error("[workflows] could not record a lead's question", error);
            }),
          );
        }
      }
    }
    await Promise.all(writes);
  }

  /** Records how a mirrored lead question ended in the workflow thread. */
  function mirrorLeadOutcome(requestId: string, outcome: QuestionRecordOutcome): Promise<void> {
    const thread = mirrored.get(requestId);
    if (!thread || outcomeMirrored.has(requestId)) return Promise.resolve();
    outcomeMirrored.add(requestId);
    return mirror(thread, { requestId, outcome });
  }

  async function answerQuestion(
    caller: SessionRef,
    questionId: string,
    answer: string,
  ): Promise<AnswerResult> {
    const saved = host
      .workflows()
      .find(
        (entry) => entry.workspaceId === caller.workspaceId && entry.sessionId === caller.sessionId,
      );
    if (!saved) return { answered: false, reason: "This thread runs no workflow." };
    for (const node of withStarting(saved).nodes) {
      const lead = leadRef(node);
      if (!lead) continue;
      const dialog = host.pendingDialogs(lead).find((entry) => entry.requestId === questionId);
      if (!dialog) continue;
      if (!isWorkflowQuestion(dialog))
        return {
          answered: false,
          reason:
            "This card waits for the user, not for you. The user answers it in this thread. Nothing was answered.",
        };
      if (answering.has(questionId))
        return {
          answered: false,
          reason:
            "This question already has an answer on its way to the lead. Nothing was answered.",
        };
      answering.add(questionId);
      try {
        await host.respond(lead, { requestId: questionId, value: answer });
      } catch (error) {
        answering.delete(questionId);
        const message = error instanceof Error ? error.message : String(error);
        return {
          answered: false,
          reason: `The lead did not take the answer: ${message}. Nothing was answered. Try again.`,
        };
      }
      return {
        answered: true,
        taskId: node.taskId,
        title: node.title,
        question: splitQuestionTitle(dialog.title).heading,
      };
    }
    return {
      answered: false,
      reason: `No open question of a lead of this workflow has the id ${questionId}. Use the question id from the workflow's message.`,
    };
  }

  /** Sends the workflow thread a notice and returns once the thread has it, not when its run ends. */
  async function tell(id: string, taskId: string, ending: Ending): Promise<void> {
    const workflow = find(id);
    const node = workflow?.nodes.find((entry) => entry.taskId === taskId);
    if (!workflow || !node) return;
    try {
      const lead = leadRef(node);
      await send(threadOf(workflow), endingNotice(workflow, node, ending), {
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
    for (const node of find(id)?.nodes ?? []) {
      if (node.status === "running" && !node.lead) {
        // Ticks are serial, so a running node with no lead was cut off by a restart.
        const error = `pi-gui stopped while starting this lead. A worktree for ${node.taskId} may be left in the project. Remove it, or start the task by hand.`;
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

  /** Archives the lead of a subtask that ended merged or completed, with its workers, once it is idle. */
  async function archiveFinishedLeads(id: string): Promise<void> {
    for (const node of find(id)?.nodes ?? []) {
      if (node.status !== "merged" || !node.lead || node.leadArchived) continue;
      const state = readState(node.lead.path);
      if (state?.stage !== "done" || state.outcome === "closed") continue;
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

  async function tickOnce(): Promise<void> {
    for (const { id } of host.workflows()) {
      await refreshResults(id);
      await archiveFinishedLeads(id);
      await startLeads(id);
    }
    await relayQuestions();
    await mirrorLeadQuestions();
  }

  const hasWorkflow = (ref: SessionRef) =>
    host
      .workflows()
      .some((entry) => entry.workspaceId === ref.workspaceId && entry.sessionId === ref.sessionId);

  type Checked =
    | { readonly workflow: WorkflowRecord; readonly nodes: WorkflowNode[]; readonly next: object }
    | { readonly saved: false; readonly reason: string };

  const checkChange = (ref: SessionRef, change: PlanChange): Checked => {
    const workflow = host
      .workflows()
      .find((entry) => entry.workspaceId === ref.workspaceId && entry.sessionId === ref.sessionId);
    if (!workflow) return { saved: false, reason: "This thread runs no workflow." };
    const unchanged =
      workflow.nodes.length === Object.keys(change.seen).length &&
      workflow.nodes.every((node) => change.seen[node.taskId] === node.status);
    if (!unchanged)
      return { saved: false, reason: "A subtask's status changed while the card was open." };
    const nodes = changePlan(workflow.nodes, change);
    if (typeof nodes === "string") return { saved: false, reason: nodes };
    const next = nextMilestones(workflow.nodes, nodes, workflow.milestones, change.milestones);
    if (typeof next === "string") return { saved: false, reason: next };
    if (planShape(nodes, next.milestones) !== change.shown)
      return { saved: false, reason: "The plan changed while the card was open." };
    return { workflow, nodes, next };
  };

  const applyChange = async (ref: SessionRef, change: PlanChange): Promise<PlanChangeResult> => {
    const first = checkChange(ref, change);
    if ("saved" in first) return first;
    for (const id of change.retry ?? []) {
      const node = first.workflow.nodes.find((entry) => entry.taskId === id);
      const lead = node && node.status === "running" ? leadRef(node) : undefined;
      if (!lead) continue;
      try {
        await host.stopLeadTree(lead);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { saved: false, reason: `The lead of ${id} could not be stopped: ${message}.` };
      }
    }
    const checked = checkChange(ref, change);
    if ("saved" in checked) return checked;
    const { milestones: _old, ...rest } = checked.workflow;
    await host.saveWorkflows(
      host
        .workflows()
        .map((entry) =>
          entry.id === checked.workflow.id
            ? { ...rest, nodes: checked.nodes, ...checked.next }
            : entry,
        ),
    );
    return { saved: true };
  };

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
    mirrorLeadQuestions,
    mirrorLeadOutcome,
    answerQuestion,
    /** Runs between passes: stops running leads being retried, then checks and saves in one synchronous step. */
    changeWorkflow(ref: SessionRef, change: PlanChange): Promise<PlanChangeResult> {
      const step = chain.then(() => applyChange(ref, change));
      chain = step.then(
        () => undefined,
        (error: unknown) => console.error("[workflows] plan change failed", error),
      );
      return step;
    },
  };
}
