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

type WorkflowTreeState = {
  readonly workflows?: readonly {
    readonly workspaceId: string;
    readonly sessionId: string;
    readonly nodes: readonly { readonly lead?: WorkspaceSessionTarget }[];
  }[];
  readonly childThreadLinks?: readonly ThreadLink[];
};

function workflowGroups(
  state: WorkflowTreeState,
  target: WorkspaceSessionTarget,
): { lead: WorkspaceSessionTarget; workers: WorkspaceSessionTarget[] }[] {
  const links = state.childThreadLinks ?? [];
  return (state.workflows ?? [])
    .filter(
      (workflow) =>
        workflow.workspaceId === target.workspaceId && workflow.sessionId === target.sessionId,
    )
    .flatMap((workflow) => workflow.nodes.flatMap((node) => (node.lead ? [node.lead] : [])))
    .map((lead) => {
      const head = { workspaceId: lead.workspaceId, sessionId: lead.sessionId };
      return { lead: head, workers: descendantThreads(links, head) };
    });
}

/** A workflow thread's subtask leads, each followed by its descendants. Empty when `target` runs no workflow. */
export function workflowTreeOf(
  state: WorkflowTreeState,
  target: WorkspaceSessionTarget,
): WorkspaceSessionTarget[] {
  return workflowGroups(state, target).flatMap((group) => [group.lead, ...group.workers]);
}

/** The same threads in archive order: each lead's workers (last started first), then the lead. */
export function workflowArchiveOrderOf(
  state: WorkflowTreeState,
  target: WorkspaceSessionTarget,
): WorkspaceSessionTarget[] {
  return workflowGroups(state, target).flatMap((group) => [
    ...[...group.workers].reverse(),
    group.lead,
  ]);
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
