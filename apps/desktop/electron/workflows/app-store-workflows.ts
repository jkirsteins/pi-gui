import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { SessionRef } from "@pi-gui/session-driver";
import {
  changePlan,
  type PlanChange,
  type PlanChangeResult,
  type WorkflowNode,
  type WorkflowRecord,
} from "../../contracts/workflows";
import { readBase, readState } from "../../../../plugins/lifecycle/src/state";
import { nextStarts, subtaskResult } from "./workflow-scheduler";

const run = promisify(execFile);

export interface WorkflowOwnerHost {
  workflows(): readonly WorkflowRecord[];
  /** Replaces the records, saves them and publishes the board state. */
  saveWorkflows(workflows: readonly WorkflowRecord[]): Promise<void>;
  workspacePath(workspaceId: string): string | undefined;
  isArchived(ref: SessionRef): boolean;
  threadTitle(ref: SessionRef): string;
  /** Starts a thread in a new worktree of the project, branched from `startPoint`. */
  startLead(input: {
    projectWorkspaceId: string;
    title: string;
    startPoint: string;
  }): Promise<{ ref: SessionRef; path: string }>;
  /** Sends a message and resolves once the thread has it, queued or with its run started; never waits for the run to end. */
  deliver(ref: SessionRef, text: string): Promise<unknown>;
}

async function git(cwd: string, ...args: string[]): Promise<string> {
  try {
    return (await run("git", args, { cwd })).stdout.trim();
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr?.trim();
    throw new Error(stderr || (error instanceof Error ? error.message : String(error)));
  }
}

/** Updates `origin/<base>` explicitly: a plain `git fetch origin <base>` leaves it alone in a single-branch clone. */
function fetchBase(cwd: string, base: string): Promise<string> {
  return git(cwd, "fetch", "origin", `+refs/heads/${base}:refs/remotes/origin/${base}`);
}

async function baseOf(projectPath: string): Promise<string> {
  const base = readBase(projectPath, await git(projectPath, "rev-parse", "--abbrev-ref", "HEAD"));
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
          "Ask the user with ask_user what to do before you act. Then call update_epic_plan: satisfied counts it as done so the subtasks waiting on it may start, retry starts it again with a new lead, and drop and edges change the rest of the plan.",
        ]),
  ].join("\n");
}

export function createWorkflowOwner(host: WorkflowOwnerHost) {
  let chain: Promise<void> = Promise.resolve();
  // One message at a time per workflow thread: two sent together lose one.
  const notices = new Map<string, Promise<void>>();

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

  /** Sends the workflow thread a notice without waiting for its run, which may wait on the user. */
  function tell(id: string, taskId: string, ending: Ending): void {
    const workflow = find(id);
    const node = workflow?.nodes.find((entry) => entry.taskId === taskId);
    if (!workflow || !node) return;
    const to = { workspaceId: workflow.workspaceId, sessionId: workflow.sessionId };
    const key = `${to.workspaceId}:${to.sessionId}`;
    const text = endingNotice(workflow, node, ending);
    notices.set(
      key,
      (notices.get(key) ?? Promise.resolve())
        .then(() => host.deliver(to, text))
        .then(
          () => undefined,
          (error: unknown) =>
            console.error("[workflows] could not tell the workflow thread", error),
        ),
    );
  }

  async function briefFailed(
    id: string,
    taskId: string,
    sessionId: string,
    error: unknown,
  ): Promise<void> {
    try {
      const node = find(id)?.nodes.find((entry) => entry.taskId === taskId);
      if (node?.status !== "running" || node.lead?.sessionId !== sessionId) return;
      const message = error instanceof Error ? error.message : String(error);
      const text = `The lead thread started but could not get its task: ${message}`;
      await patch(id, taskId, { status: "failed", error: text });
      tell(id, taskId, { kind: "not-started", reason: text });
    } catch (failure) {
      console.error("[workflows] could not save a failed lead brief", failure);
    }
  }

  const briefing = new Set<string>();

  function briefText(workflow: WorkflowRecord, node: WorkflowNode): string {
    const title = host.threadTitle({
      workspaceId: workflow.workspaceId,
      sessionId: workflow.sessionId,
    });
    return `Work on backlog task ${node.taskId}: ${node.title}. It is a subtask of ${workflow.parentTask}, run by the epic workflow in the thread "${title}". The backlog task is your requirement; read it with task_view. Pass backlog_task ${node.taskId} to set_stage.`;
  }

  /** Sends the lead its first message without waiting for its run, and saves that it has it. */
  function brief(id: string, taskId: string): void {
    const workflow = find(id);
    const node = workflow?.nodes.find((entry) => entry.taskId === taskId);
    if (!workflow || !node || node.status !== "running" || !node.lead) return;
    const lead = node.lead;
    briefing.add(lead.sessionId);
    host.deliver(lead, briefText(workflow, node)).then(
      async () => {
        try {
          const current = find(id)?.nodes.find((entry) => entry.taskId === taskId);
          if (current?.status === "running" && current.lead?.sessionId === lead.sessionId)
            await patch(id, taskId, {
              lead: { workspaceId: lead.workspaceId, sessionId: lead.sessionId, path: lead.path },
            });
        } catch (failure) {
          console.error("[workflows] could not save that a lead got its brief", failure);
        } finally {
          briefing.delete(lead.sessionId);
        }
      },
      async (error: unknown) => {
        try {
          await briefFailed(id, taskId, lead.sessionId, error);
        } finally {
          briefing.delete(lead.sessionId);
        }
      },
    );
  }

  async function refreshResults(id: string): Promise<void> {
    for (const taskId of (find(id)?.nodes ?? []).map((entry) => entry.taskId)) {
      // Read again: the saves below are awaits, and a retry or a failed brief may have changed this node since.
      // From this read to the save there is no await, so the check and the write are one step.
      const node = find(id)?.nodes.find((entry) => entry.taskId === taskId);
      if (!node) continue;
      if (node.status === "running" && !node.lead) {
        // Ticks are serial, so a running node with no lead was cut off by a restart.
        const error = `pi-gui stopped while starting this lead. A worktree for ${node.taskId} may be left in the project. Remove it, or start the task by hand.`;
        await patch(id, node.taskId, { status: "failed", error });
        tell(id, node.taskId, { kind: "not-started", reason: error });
        continue;
      }
      if ((node.status !== "running" && node.status !== "failed") || !node.lead) continue;
      const state = readState(node.lead.path);
      const status = subtaskResult(node.status, state);
      if (status !== node.status) {
        await patch(
          id,
          node.taskId,
          status === "merged" ? { status, error: undefined } : { status },
        );
        if (status === "failed") tell(id, node.taskId, { kind: "closed", reason: state?.reason });
        else if (state?.outcome === "completed")
          tell(id, node.taskId, { kind: "completed", reason: state.reason });
      }
      const current = find(id)?.nodes.find((entry) => entry.taskId === taskId);
      if (
        current?.status === "running" &&
        current.lead?.briefPending &&
        !briefing.has(current.lead.sessionId)
      )
        brief(id, taskId);
    }
  }

  async function startLeads(id: string): Promise<void> {
    // One start per pass of the loop, so each start sees the results and the archive state left by the one before.
    for (;;) {
      const workflow = find(id);
      const projectPath = workflow && host.workspacePath(workflow.projectWorkspaceId);
      if (!workflow || !projectPath) return;
      const archived = host.isArchived({
        workspaceId: workflow.workspaceId,
        sessionId: workflow.sessionId,
      });
      const taskId = nextStarts(workflow, archived)[0];
      const node = workflow.nodes.find((entry) => entry.taskId === taskId);
      if (!node) return;
      // Saved before the worktree exists, so a restart never starts a second lead.
      await patch(id, node.taskId, { status: "running" });
      try {
        const base = await baseOf(projectPath);
        await fetchBase(projectPath, base);
        // The saves and the fetch above are awaits; the workflow may have been archived during them.
        if (host.isArchived({ workspaceId: workflow.workspaceId, sessionId: workflow.sessionId })) {
          await patch(id, node.taskId, { status: "waiting" });
          return;
        }
        const lead = await host.startLead({
          projectWorkspaceId: workflow.projectWorkspaceId,
          title: `${node.taskId} ${node.title}`,
          startPoint: `origin/${base}`,
        });
        await patch(id, node.taskId, {
          lead: { ...lead.ref, path: lead.path, briefPending: true },
        });
        brief(id, node.taskId);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await patch(id, node.taskId, { status: "failed", error: message });
        tell(id, node.taskId, { kind: "not-started", reason: message });
      }
    }
  }

  async function tickOnce(): Promise<void> {
    for (const { id } of host.workflows()) {
      await refreshResults(id);
      await startLeads(id);
    }
  }

  const hasWorkflow = (ref: SessionRef) =>
    host
      .workflows()
      .some((entry) => entry.workspaceId === ref.workspaceId && entry.sessionId === ref.sessionId);

  return {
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
    /** Checks and saves the change in one synchronous step, against the workflow as it is now. */
    changeWorkflow(ref: SessionRef, change: PlanChange): Promise<PlanChangeResult> {
      const workflow = host
        .workflows()
        .find(
          (entry) => entry.workspaceId === ref.workspaceId && entry.sessionId === ref.sessionId,
        );
      if (!workflow)
        return Promise.resolve({ saved: false, reason: "This thread runs no workflow." });
      const unchanged =
        workflow.nodes.length === Object.keys(change.seen).length &&
        workflow.nodes.every((node) => change.seen[node.taskId] === node.status);
      if (!unchanged)
        return Promise.resolve({
          saved: false,
          reason: "A subtask's status changed while the card was open.",
        });
      const nodes = changePlan(workflow.nodes, change);
      if (typeof nodes === "string") return Promise.resolve({ saved: false, reason: nodes });
      return host
        .saveWorkflows(
          host.workflows().map((entry) => (entry === workflow ? { ...entry, nodes } : entry)),
        )
        .then(() => ({ saved: true as const }));
    },
  };
}
