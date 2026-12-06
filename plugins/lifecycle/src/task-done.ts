import type { Assignment } from "./assign.ts";
import type { Stage } from "./stages.ts";

/**
 * Event on pi's extension event bus: a lead's task entered done. pi-gui then stops the threads
 * the lead started and completes their scheduled tasks, with no agent tool call involved.
 */
export const TASK_DONE_EVENT = "pi-gui:task-done";

/** Only the lead's own move into done signals, once; staying at done or other moves do not. */
export function signalsTaskDone(assignment: Assignment, from: Stage, to: Stage): boolean {
  return (
    assignment.kind === "role" && assignment.role === "lead" && to === "done" && from !== "done"
  );
}
