import type { AppView, DesktopAppState, WorkspaceSessionTarget } from "./desktop-state";

export interface ArchiveSelection {
  readonly selectedWorkspaceId: string;
  readonly selectedSessionId: string;
  readonly activeView: AppView;
}

export interface ArchiveFamilyState {
  readonly selectedWorkspaceId?: string;
  readonly selectedSessionId?: string;
  readonly selectedStartId?: string;
  readonly activeView?: DesktopAppState["activeView"];
  readonly workspaces: DesktopAppState["workspaces"];
  readonly childThreadLinks?: DesktopAppState["childThreadLinks"];
  readonly workflows?: DesktopAppState["workflows"];
}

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

/** Every thread under `target`, each after the threads under it; `target` itself is left out. */
export function archiveOrderUnder(
  state: WorkflowTreeState,
  target: WorkspaceSessionTarget,
): WorkspaceSessionTarget[] {
  const links = state.childThreadLinks ?? [];
  const workflows = state.workflows ?? [];
  const seen = new Set([key(target)]);
  const ordered: WorkspaceSessionTarget[] = [];
  const visit = (parent: WorkspaceSessionTarget) => {
    const linked = links
      .filter(
        (link) =>
          link.parentWorkspaceId === parent.workspaceId &&
          link.parentSessionId === parent.sessionId,
      )
      .map((link) => ({ workspaceId: link.childWorkspaceId, sessionId: link.childSessionId }))
      .reverse();
    const leads = workflows
      .filter(
        (workflow) =>
          workflow.workspaceId === parent.workspaceId && workflow.sessionId === parent.sessionId,
      )
      .flatMap((workflow) => workflow.nodes.flatMap((node) => (node.lead ? [node.lead] : [])))
      .map((lead) => ({ workspaceId: lead.workspaceId, sessionId: lead.sessionId }));
    for (const child of [...linked, ...leads]) {
      if (seen.has(key(child))) continue;
      seen.add(key(child));
      visit(child);
      ordered.push(child);
    }
  };
  visit(target);
  return ordered;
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
): ArchiveSelection {
  const onScreen = archived.some(
    (thread) =>
      thread.workspaceId === state.selectedWorkspaceId &&
      thread.sessionId === state.selectedSessionId,
  );
  if (!onScreen) {
    return {
      selectedWorkspaceId: state.selectedWorkspaceId ?? "",
      selectedSessionId: state.selectedSessionId ?? "",
      activeView: "threads",
    };
  }
  return {
    selectedWorkspaceId: rootWorkspaceId,
    selectedSessionId: "",
    activeView: "new-thread",
  };
}

/** Where the window goes after one thread, with no descendants, is archived: the next thread of its project. */
export function selectionAfterArchiving(
  state: ArchiveFamilyState,
  target: WorkspaceSessionTarget,
): ArchiveSelection {
  const unchanged: ArchiveSelection = {
    selectedWorkspaceId: state.selectedWorkspaceId ?? "",
    selectedSessionId: state.selectedSessionId ?? "",
    activeView: "threads",
  };
  if (
    state.selectedWorkspaceId !== target.workspaceId ||
    state.selectedSessionId !== target.sessionId
  ) {
    return unchanged;
  }

  const targetWorkspace = state.workspaces.find((w) => w.id === target.workspaceId);
  if (!targetWorkspace) return unchanged;

  const rootWorkspaceId =
    targetWorkspace.kind === "worktree"
      ? (targetWorkspace.rootWorkspaceId ?? targetWorkspace.id)
      : targetWorkspace.id;
  const rankedCandidates = state.workspaces
    .filter((w) => w.id === rootWorkspaceId || w.rootWorkspaceId === rootWorkspaceId)
    .flatMap((w) =>
      w.sessions
        .filter((s) => s.id !== target.sessionId || w.id !== target.workspaceId)
        .filter((s) => !s.archivedAt && !s.archivePending)
        .map((s) => ({ workspaceId: w.id, session: s })),
    )
    .sort((left, right) => {
      if (left.workspaceId === target.workspaceId && right.workspaceId !== target.workspaceId)
        return -1;
      if (left.workspaceId !== target.workspaceId && right.workspaceId === target.workspaceId)
        return 1;
      if (left.session.updatedAt !== right.session.updatedAt) {
        return right.session.updatedAt.localeCompare(left.session.updatedAt);
      }
      return left.session.title.localeCompare(right.session.title);
    });

  const next = rankedCandidates[0];
  return {
    selectedWorkspaceId: next?.workspaceId ?? target.workspaceId,
    selectedSessionId: next?.session.id ?? "",
    activeView: "threads",
  };
}

/** The open threads archived with `target`: its descendants, then a workflow's leads and their workers. */
export function archiveFamilyOf(
  state: ArchiveFamilyState,
  target: WorkspaceSessionTarget,
): WorkspaceSessionTarget[] {
  const isOpen = (thread: WorkspaceSessionTarget) =>
    state.workspaces
      .find((workspace) => workspace.id === thread.workspaceId)
      ?.sessions.some((session) => session.id === thread.sessionId && !session.archivedAt) ?? false;
  return [
    ...descendantThreads(state.childThreadLinks ?? [], target),
    ...workflowTreeOf(state, target),
  ].filter(isOpen);
}

/** Like selectionAfterArchive, but undefined when the window moved while the archive was held. */
export function selectionAfterHeldArchive(
  before: Omit<ArchiveSelection, "activeView"> & {
    readonly activeView?: AppView;
    readonly selectedStartId?: string;
  },
  state: ArchiveFamilyState,
  target: WorkspaceSessionTarget,
  family: readonly WorkspaceSessionTarget[],
): ArchiveSelection | undefined {
  if (
    (state.selectedWorkspaceId ?? "") !== before.selectedWorkspaceId ||
    (state.selectedSessionId ?? "") !== before.selectedSessionId ||
    state.activeView !== before.activeView ||
    (state.selectedStartId ?? "") !== (before.selectedStartId ?? "")
  ) {
    return undefined;
  }
  return selectionAfterArchive(state, target, family);
}

/** Where the window goes when `target` and `family` are archived. */
export function selectionAfterArchive(
  state: ArchiveFamilyState,
  target: WorkspaceSessionTarget,
  family: readonly WorkspaceSessionTarget[],
): ArchiveSelection {
  const targetWorkspace = state.workspaces.find((workspace) => workspace.id === target.workspaceId);
  const rootWorkspaceId = targetWorkspace?.rootWorkspaceId ?? target.workspaceId;
  const selection =
    family.length > 0
      ? selectionAfterArchivingFamily(state, [target, ...family], rootWorkspaceId)
      : selectionAfterArchiving(state, target);
  return state.activeView === "new-thread" ? { ...selection, activeView: "new-thread" } : selection;
}
