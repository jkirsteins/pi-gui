import type { Assignment } from "./assign.ts";

export interface NotificationDecision {
  /** The thread sends no notification of any kind. */
  muted: boolean;
}

/** Workers are silent; the lead and a thread without a role are not. */
export function notificationDecision(assignment: Assignment): NotificationDecision {
  return { muted: assignment.kind === "role" && assignment.role !== "lead" };
}
