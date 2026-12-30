/**
 * pi-gui shows one status line per thread and only the first status in it. The stage and any
 * warning therefore share one line, warning first. The store is process-wide and keyed by
 * session, because the two extensions that write to it may be loaded as separate module copies.
 */
interface DockState {
  stage?: string;
  warning?: string;
}

/** The one status key both extensions write to. */
export const DOCK_STATUS_KEY = "lifecycle";

const STORE = Symbol.for("pi-lifecycle.dock");
const store = ((globalThis as Record<symbol, unknown>)[STORE] ??= new Map<
  string,
  DockState
>()) as Map<string, DockState>;

function entry(sessionId: string): DockState {
  let state = store.get(sessionId);
  if (!state) {
    state = {};
    store.set(sessionId, state);
  }
  return state;
}

export function setDockStage(sessionId: string, text: string | undefined): void {
  entry(sessionId).stage = text;
}

export function dockStage(sessionId: string): string | undefined {
  return store.get(sessionId)?.stage;
}

export function setDockWarning(sessionId: string, text: string | undefined): void {
  entry(sessionId).warning = text;
}

/** The single status line for a thread, or undefined when there is nothing to show. */
export function dockText(sessionId: string): string | undefined {
  const state = store.get(sessionId);
  const parts = [state?.warning, state?.stage].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(" | ") : undefined;
}
