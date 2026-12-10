import type { Assignment } from "./assign.ts";
import type { TaskState } from "./state.ts";

export interface ArchiveOfferInput {
  /** The run that just settled was stopped by the user. */
  aborted: boolean;
  /** The thread can show question cards. */
  hasUI: boolean;
  /** The lifecycle applies: a task worktree of a repository that uses OpenSpec. */
  active: boolean;
  assignment: Assignment;
  state: TaskState;
  /** The lead runs a subtask of an epic workflow. */
  workflowLead: boolean;
  /** This plugin instance already has the archive card open. */
  cardOpen: boolean;
}

export const ARCHIVE_QUESTION = "Task done. Archive this thread?";
export const ARCHIVE_OPTION = "Archive task";
export const KEEP_OPTION = "Keep open";

/** Only a lead whose task is at Done is offered the archive, once at a time, unless the user kept the task open. */
export function shouldOfferArchive(input: ArchiveOfferInput): boolean {
  const { assignment, state } = input;
  return (
    !input.aborted &&
    input.hasUI &&
    input.active &&
    !input.cardOpen &&
    !input.workflowLead &&
    assignment.kind === "role" &&
    assignment.role === "lead" &&
    state.stage === "done" &&
    state.archiveOffer !== "kept"
  );
}
