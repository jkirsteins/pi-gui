import type { DesktopAppState, SessionExtensionUiUpdate } from "../../contracts/desktop-state";
import type { RemoteBridgeOwner } from "./remote-bridge-owner";
import { projectThreads } from "./phone-projection";

/** The state source the badge watcher needs: the same three members as `PhoneViewHost`. */
export interface PhoneBadgeHost {
  snapshot(): DesktopAppState;
  subscribe(listener: (state: DesktopAppState) => void): () => void;
  subscribeToExtensionUi(listener: (update: SessionExtensionUiUpdate) => void): () => void;
}

export interface PhoneBadgeUpdate {
  readonly count: number;
  /** The sorted ids of threads that stopped waiting since the last update. */
  readonly done: readonly string[];
}

/** The ids of every thread the phone marks "Needs you", workers and workflow subtasks included. */
export function waitingThreads(state: DesktopAppState): Set<string> {
  return measure(state).waiting;
}

/** The number of rows in the phone's thread list that show "Needs you". */
export function waitingThreadCount(state: DesktopAppState): number {
  return measure(state).count;
}

function measure(state: DesktopAppState): { count: number; waiting: Set<string> } {
  const projected = projectThreads(state);
  const shown = new Set(projected.projects.map((project) => project.id));
  const waiting = new Set<string>();
  let count = 0;
  for (const thread of projected.threads) {
    if (!thread.needs_you) continue;
    waiting.add(thread.id);
    if (
      thread.task_lead === undefined &&
      thread.workflow_thread === undefined &&
      shown.has(thread.project_id)
    ) {
      count += 1;
    }
  }
  return { count, waiting };
}

/**
 * Sends the waiting count at start, and after each change where the count changed or a thread
 * stopped waiting. Returns the function that stops watching.
 */
export function watchPhoneBadge(
  host: PhoneBadgeHost,
  send: (update: PhoneBadgeUpdate) => void,
): () => void {
  let last = measure(host.snapshot());
  send({ count: last.count, done: [] });
  const check = () => {
    const next = measure(host.snapshot());
    const done = [...last.waiting].filter((id) => !next.waiting.has(id)).sort();
    const changed = next.count !== last.count;
    last = next;
    if (changed || done.length > 0) send({ count: next.count, done });
  };
  const stopState = host.subscribe(check);
  const stopUi = host.subscribeToExtensionUi(check);
  return () => {
    stopState();
    stopUi();
  };
}

/** The badge watcher's sink: sends through the running bridge, if any. */
export function phoneBadgeSink(
  owner: () => RemoteBridgeOwner | undefined,
): (update: PhoneBadgeUpdate) => void {
  return (update) => owner()?.setBadge(update);
}
