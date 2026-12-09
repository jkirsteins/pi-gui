import { execFile } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import type { SessionRef } from "@pi-gui/session-driver";
import type { WorkflowNode, WorkflowRecord } from "../../contracts/workflows";
import { readBase, readState, taskDir } from "../../../../plugins/lifecycle/src/state";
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

function writeBuildWaits(root: string, waitsOn: readonly string[]): void {
  mkdirSync(taskDir(root), { recursive: true });
  writeFileSync(join(taskDir(root), "build-waits.json"), JSON.stringify({ waitsOn }));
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
      if (node.status !== "running" || !node.lead) continue;
      const status = subtaskResult(node.status, readState(node.lead.path));
      if (status !== node.status) await patch(id, node.taskId, { status });
    }
  }

  async function releaseBuildHolds(id: string): Promise<void> {
    const workflow = find(id);
    const projectPath = workflow && host.workspacePath(workflow.projectWorkspaceId);
    if (!workflow || !projectPath) return;
    for (const node of workflow.nodes) {
      const waits = node.buildWaitsOn ?? [];
      const merged = (taskId: string) =>
        workflow.nodes.find((entry) => entry.taskId === taskId)?.status === "merged";
      if (!node.lead || waits.length === 0 || !waits.every(merged)) continue;
      await patch(id, node.taskId, { buildWaitsOn: [] });
      writeBuildWaits(node.lead.path, []);
      let outcome: string;
      try {
        const base = await baseOf(projectPath);
        await git(node.lead.path, "fetch", "origin", base);
        await git(node.lead.path, "merge", "--ff-only", `origin/${base}`);
        outcome = `${waits.join(", ")} merged on ${base}. Your worktree now matches origin/${base}.`;
      } catch (error) {
        outcome = `${waits.join(", ")} merged. Your worktree could not be brought up to date: ${error instanceof Error ? error.message : String(error)}. Have the implementer merge origin/<base> before the build.`;
      }
      await host.deliver(
        node.lead,
        `${outcome} If the user approved your design, call set_stage with stage build now.`,
      );
    }
  }

  async function startLeads(id: string): Promise<void> {
    const workflow = find(id);
    const projectPath = workflow && host.workspacePath(workflow.projectWorkspaceId);
    if (!workflow || !projectPath) return;
    const archived = host.isArchived({
      workspaceId: workflow.workspaceId,
      sessionId: workflow.sessionId,
    });
    for (const taskId of nextStarts(workflow, archived)) {
      const node = workflow.nodes.find((entry) => entry.taskId === taskId)!;
      const waits = node.waitsOn
        .filter(
          (edge) =>
            edge.kind === "order" &&
            workflow.nodes.find((entry) => entry.taskId === edge.taskId)?.status !== "merged",
        )
        .map((edge) => edge.taskId);
      try {
        const base = await baseOf(projectPath);
        await git(projectPath, "fetch", "origin", base);
        const lead = await host.startLead({
          projectWorkspaceId: workflow.projectWorkspaceId,
          title: `${node.taskId} ${node.title}`,
          startPoint: `origin/${base}`,
        });
        writeBuildWaits(lead.path, waits);
        // Saved before the message, so a restart never starts a second lead.
        await patch(id, taskId, {
          status: "running",
          lead: { ...lead.ref, path: lead.path },
          buildWaitsOn: waits,
        });
        await host.deliver(
          lead.ref,
          `Work on backlog task ${node.taskId}: ${node.title}. It is a subtask of ${workflow.parentTask}, run by the epic workflow in the thread "${host.threadTitle({ workspaceId: workflow.workspaceId, sessionId: workflow.sessionId })}". The backlog task is your requirement; read it with task_view. Pass backlog_task ${node.taskId} to set_stage.`,
        );
      } catch (error) {
        await patch(id, taskId, {
          status: "failed",
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  async function tickOnce(): Promise<void> {
    for (const { id } of host.workflows()) {
      await refreshResults(id);
      await releaseBuildHolds(id);
      await startLeads(id);
    }
  }

  return {
    /** Runs one pass over every workflow; passes never overlap. */
    tick(): Promise<void> {
      const pass = chain.then(tickOnce);
      chain = pass.catch((error: unknown) => console.error("[workflows] tick failed", error));
      return pass;
    },
    hasWorkflow: (ref: SessionRef) =>
      host
        .workflows()
        .some(
          (entry) => entry.workspaceId === ref.workspaceId && entry.sessionId === ref.sessionId,
        ),
  };
}
