import type { Assignment } from "./assign.ts";
import type { TaskState } from "./state.ts";

export interface NotificationDecision {
  /** The thread sends no notification of any kind. */
  muted: boolean;
  /** A notification the thread asks the app to send now. */
  body?: string;
}

/** Workers are silent. A lead asks for one notification when its task first waits at monitor. */
export function notificationDecision(
  assignment: Assignment,
  state: TaskState,
): NotificationDecision {
  if (assignment.kind !== "role") return { muted: false };
  if (assignment.role !== "lead") return { muted: true };
  if (state.stage !== "monitor" || state.notified === "monitor") return { muted: false };
  const task = state.taskName ?? "The task";
  return {
    muted: false,
    body: `${task}: the pull request is ready to merge. Merge it, or tell the lead to.`,
  };
}
