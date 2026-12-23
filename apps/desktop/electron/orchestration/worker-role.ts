import { parseBrief } from "../../../../plugins/lifecycle/src/roles";
import type { WorkerRole } from "../../contracts/task-threads";

/** The worker role a child's brief names; undefined for no brief, a bad brief, or a lead brief. */
export function workerRoleOfBrief(goal: string): WorkerRole | undefined {
  const brief = parseBrief(goal);
  if (!brief || "error" in brief || brief.role === "lead") return undefined;
  return brief.role;
}
