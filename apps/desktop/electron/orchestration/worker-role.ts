import { parseBrief } from "../../../../plugins/lifecycle/src/roles";
import type { OrchestrationChildThread, WorkspaceRecord } from "../../contracts/desktop-state";
import { isTaskWorkspace, type WorkerRole } from "../../contracts/task-threads";

/** The worker role a child's brief names; undefined for no brief, a bad brief, or a lead brief. */
export function workerRoleOfBrief(goal: string): WorkerRole | undefined {
  const brief = parseBrief(goal);
  if (!brief || "error" in brief || brief.role === "lead") return undefined;
  return brief.role;
}

/** A child has a worker role only in a task workspace. */
export function workerRoleOfChild(
  workspaces: readonly WorkspaceRecord[],
): (child: OrchestrationChildThread) => WorkerRole | undefined {
  const tasks = new Set(workspaces.filter(isTaskWorkspace).map((workspace) => workspace.id));
  return (child) => (tasks.has(child.childWorkspaceId) ? workerRoleOfBrief(child.goal) : undefined);
}
