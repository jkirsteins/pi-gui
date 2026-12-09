import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { SessionRef } from "@pi-gui/session-driver";
import type { WorkflowNode, WorkflowRecord } from "../../contracts/workflows";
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

export function createWorkflowOwner(host: WorkflowOwnerHost) {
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

  async function refreshResults(id: string): Promise<void> {
    for (const node of find(id)?.nodes ?? []) {
      if (node.status !== "running") continue;
      if (!node.lead) {
        // Ticks are serial, so a running node with no lead was cut off by a restart.
        await patch(id, node.taskId, {
          status: "failed",
          error: `pi-gui stopped while starting this lead. A worktree for ${node.taskId} may be left in the project. Remove it, or start the task by hand.`,
        });
        continue;
      }
      const status = subtaskResult(node.status, readState(node.lead.path));
      if (status !== node.status) await patch(id, node.taskId, { status });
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
        await patch(id, node.taskId, { lead: { ...lead.ref, path: lead.path } });
        await host.deliver(
          lead.ref,
          `Work on backlog task ${node.taskId}: ${node.title}. It is a subtask of ${workflow.parentTask}, run by the epic workflow in the thread "${host.threadTitle({ workspaceId: workflow.workspaceId, sessionId: workflow.sessionId })}". The backlog task is your requirement; read it with task_view. Pass backlog_task ${node.taskId} to set_stage.`,
        );
      } catch (error) {
        await patch(id, node.taskId, {
          status: "failed",
          error: error instanceof Error ? error.message : String(error),
        });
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
  };
}
