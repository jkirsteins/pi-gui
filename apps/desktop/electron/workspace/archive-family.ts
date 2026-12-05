import type { WorkspaceSessionTarget } from "../../contracts/desktop-state";
import type { RefreshStateOptions } from "../application/refresh-state-options";

interface ThreadLink {
  readonly parentWorkspaceId: string;
  readonly parentSessionId: string;
  readonly childWorkspaceId: string;
  readonly childSessionId: string;
}

const key = (target: WorkspaceSessionTarget) => `${target.workspaceId}:${target.sessionId}`;

/**
 * Every thread started, directly or through its children, by `target`: breadth first, each once.
 * Archiving a thread archives these with it, so finished workers do not linger as loose rows.
 */
export function descendantThreads(
  links: readonly ThreadLink[],
  target: WorkspaceSessionTarget,
): WorkspaceSessionTarget[] {
  const seen = new Set([key(target)]);
  const found: WorkspaceSessionTarget[] = [];
  const queue = [target];
  for (let parent = queue.shift(); parent; parent = queue.shift()) {
    for (const link of links) {
      if (
        link.parentWorkspaceId !== parent.workspaceId ||
        link.parentSessionId !== parent.sessionId
      )
        continue;
      const child = { workspaceId: link.childWorkspaceId, sessionId: link.childSessionId };
      if (seen.has(key(child))) continue;
      seen.add(key(child));
      found.push(child);
      queue.push(child);
    }
  }
  return found;
}

/**
 * Where the window goes after the user archives a thread and its descendants. If the thread on
 * screen was one of them, show the New thread screen for that project instead of jumping to
 * some other thread; otherwise leave the selection alone.
 */
export function selectionAfterArchivingFamily(
  state: { readonly selectedWorkspaceId?: string; readonly selectedSessionId?: string },
  archived: readonly WorkspaceSessionTarget[],
  rootWorkspaceId: string,
): RefreshStateOptions {
  const onScreen = archived.some(
    (thread) =>
      thread.workspaceId === state.selectedWorkspaceId &&
      thread.sessionId === state.selectedSessionId,
  );
  if (!onScreen) {
    return {
      selectedWorkspaceId: state.selectedWorkspaceId,
      selectedSessionId: state.selectedSessionId,
      clearLastError: true,
      activeView: "threads",
    };
  }
  return {
    selectedWorkspaceId: rootWorkspaceId,
    selectedSessionId: "",
    clearLastError: true,
    activeView: "new-thread",
  };
}
