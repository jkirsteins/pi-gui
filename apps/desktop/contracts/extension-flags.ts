/** Flags the app sets itself: they reach pi but are never listed for the user or remembered as defaults. */
export const APP_OWNED_FLAG_PREFIX = "pi-gui-";

export const TASK_KIND_FLAG = "pi-gui-task-kind";

/** Set to the workflow thread's session id on the lead of an epic workflow subtask. */
export const WORKFLOW_LEAD_FLAG = "pi-gui-workflow-lead";

/** Set to the calling thread's id on a thread that start_thread started. */
export const STARTED_BY_FLAG = "pi-gui-started-by";

export function isAppOwnedFlag(name: string): boolean {
  return name.startsWith(APP_OWNED_FLAG_PREFIX);
}

/** Set to true by New thread when the user picked a model there. */
export const MODEL_PICKED_FLAG = "pi-gui-model-picked";

/** Set by New thread to the effort the user picked there. */
export const EFFORT_PICKED_FLAG = "pi-gui-effort-picked";

/** Set to true on the thread New project starts. */
export const BOOTSTRAP_FLAG = "pi-gui-bootstrap";
