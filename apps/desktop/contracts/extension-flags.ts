/** Flags the app sets itself: they reach pi but are never listed for the user or remembered as defaults. */
export const APP_OWNED_FLAG_PREFIX = "pi-gui-";

export const TASK_KIND_FLAG = "pi-gui-task-kind";

export function isAppOwnedFlag(name: string): boolean {
  return name.startsWith(APP_OWNED_FLAG_PREFIX);
}
