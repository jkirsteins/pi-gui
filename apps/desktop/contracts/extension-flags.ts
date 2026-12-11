/** Flags the app sets itself: they reach pi but are never listed for the user or remembered as defaults. */
export const APP_OWNED_FLAG_PREFIX = "pi-gui-";

export const TASK_KIND_FLAG = "pi-gui-task-kind";

/** Set to the workflow thread's session id on the lead of an epic workflow subtask. */
export const WORKFLOW_LEAD_FLAG = "pi-gui-workflow-lead";

export function isAppOwnedFlag(name: string): boolean {
  return name.startsWith(APP_OWNED_FLAG_PREFIX);
}
