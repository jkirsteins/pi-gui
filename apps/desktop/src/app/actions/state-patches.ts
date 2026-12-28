import { archiveFamilyOf, selectionAfterArchive } from "../../../contracts/archive-family";
import type {
  AppView,
  DesktopAppState,
  SessionRecord,
  ThreadGrouping,
  WorkspaceRecord,
  WorkspaceSessionTarget,
} from "../../../contracts/desktop-state";

type StatePatch = (state: DesktopAppState) => DesktopAppState;

/** Returns the state unchanged when the target thread is gone, so a patch can re-run on any state. */
export function patchSession(
  target: WorkspaceSessionTarget,
  change: (session: SessionRecord) => SessionRecord,
): StatePatch {
  return (state) => {
    const workspace = state.workspaces.find((entry) => entry.id === target.workspaceId);
    if (!workspace?.sessions.some((entry) => entry.id === target.sessionId)) {
      return state;
    }
    return {
      ...state,
      workspaces: state.workspaces.map((entry) =>
        entry === workspace
          ? {
              ...entry,
              sessions: entry.sessions.map((session) =>
                session.id === target.sessionId ? change(session) : session,
              ),
            }
          : entry,
      ),
    };
  };
}

/** Returns the state unchanged when the project is gone. */
export function patchWorkspace(
  workspaceId: string,
  change: (workspace: WorkspaceRecord) => WorkspaceRecord,
): StatePatch {
  return (state) => {
    if (!state.workspaces.some((entry) => entry.id === workspaceId)) {
      return state;
    }
    return {
      ...state,
      workspaces: state.workspaces.map((entry) =>
        entry.id === workspaceId ? change(entry) : entry,
      ),
    };
  };
}

export function renameSessionPatch(target: WorkspaceSessionTarget, title: string): StatePatch {
  return patchSession(target, (session) => ({ ...session, title }));
}

/** Mirrors main: a pinned thread goes first in the pinned order. */
export function pinSessionPatch(target: WorkspaceSessionTarget, pinned: boolean): StatePatch {
  const key = `${target.workspaceId}:${target.sessionId}`;
  const fallbackPinnedAt = new Date().toISOString();
  const setPinnedAt = patchSession(target, (session) => ({
    ...session,
    pinnedAt: pinned ? (session.pinnedAt ?? fallbackPinnedAt) : undefined,
  }));
  return (state) => {
    const next = setPinnedAt(state);
    if (next === state) {
      return state;
    }
    const others = state.pinnedSessionOrder.filter((entry) => entry !== key);
    return {
      ...next,
      pinnedSessionOrder: pinned ? [key, ...others] : others,
    };
  };
}

export function renameWorkspacePatch(workspaceId: string, name: string): StatePatch {
  return patchWorkspace(workspaceId, (workspace) => ({ ...workspace, name }));
}

export function activeViewPatch(view: AppView): StatePatch {
  return (state) => (state.activeView === view ? state : { ...state, activeView: view });
}

// Main's nonces are never negative, so the draft hook reloads main's draft once this overlay is gone.
const OPTIMISTIC_DRAFT_SYNC_NONCE = -1;

function clearedThreadFields(state: DesktopAppState): DesktopAppState {
  return {
    ...state,
    composerDraft: "",
    composerDraftSyncNonce: OPTIMISTIC_DRAFT_SYNC_NONCE,
    composerDraftSyncSource: "pending-selection",
    composerAttachments: [],
    queuedComposerMessages: [],
    editingQueuedMessageId: undefined,
    overtakenQueuedEdit: undefined,
    lastError: undefined,
  };
}

/** Returns the state unchanged when the thread is gone; stops clearing once main has the thread selected. */
export function selectThreadPatch(target: WorkspaceSessionTarget): StatePatch {
  return (state) => {
    const workspace = state.workspaces.find((entry) => entry.id === target.workspaceId);
    if (!workspace?.sessions.some((entry) => entry.id === target.sessionId)) {
      return state;
    }
    if (
      state.selectedWorkspaceId === target.workspaceId &&
      state.selectedSessionId === target.sessionId
    ) {
      return activeViewPatch("threads")(state);
    }
    return {
      ...clearedThreadFields(state),
      selectedWorkspaceId: target.workspaceId,
      selectedSessionId: target.sessionId,
      activeView: "threads",
    };
  };
}

/** Mirrors main: the project's first thread that is not archived, or none. */
export function selectWorkspacePatch(workspaceId: string): StatePatch {
  return (state) => {
    const workspace = state.workspaces.find((entry) => entry.id === workspaceId);
    if (!workspace) {
      return state;
    }
    if (state.selectedWorkspaceId === workspaceId) {
      return activeViewPatch("threads")(state);
    }
    return {
      ...clearedThreadFields(state),
      selectedWorkspaceId: workspaceId,
      selectedSessionId: workspace.sessions.find((session) => !session.archivedAt)?.id ?? "",
      activeView: "threads",
    };
  };
}

/**
 * Mirrors main's archive: the thread and its family leave every list, and the selection moves
 * where main will move it. The family and the selection are fixed at the click, because main's
 * pushed states show a half-archived family while it works.
 */
export function archiveSessionPatch(
  state: DesktopAppState,
  target: WorkspaceSessionTarget,
): StatePatch {
  const family = archiveFamilyOf(state, target);
  const next = selectionAfterArchive(state, target, family);
  const before = {
    selectedWorkspaceId: state.selectedWorkspaceId,
    selectedSessionId: state.selectedSessionId,
    activeView: state.activeView,
  };
  const marks = [target, ...family].map((thread) =>
    patchSession(thread, (session) => ({ ...session, archivePending: true as const })),
  );
  return (live) => {
    const marked = marks.reduce((current, mark) => mark(current), live);
    const unmoved =
      live.selectedWorkspaceId === before.selectedWorkspaceId &&
      live.selectedSessionId === before.selectedSessionId &&
      live.activeView === before.activeView;
    const moves =
      next.selectedWorkspaceId !== before.selectedWorkspaceId ||
      next.selectedSessionId !== before.selectedSessionId ||
      next.activeView !== before.activeView;
    if (!unmoved || !moves) return marked;
    return {
      ...(next.selectedSessionId !== live.selectedSessionId ? clearedThreadFields(marked) : marked),
      ...next,
    };
  };
}

/** Mirrors main's restore: the thread is no longer archived, and it opens when the project has none open. */
export function restoreSessionPatch(target: WorkspaceSessionTarget): StatePatch {
  const unarchive = patchSession(target, (session) => ({ ...session, archivedAt: undefined }));
  return (state) => {
    const restored = unarchive(state);
    if (restored === state) return state;
    const opens = state.selectedWorkspaceId === target.workspaceId && !state.selectedSessionId;
    return {
      ...(opens ? clearedThreadFields(restored) : restored),
      selectedSessionId: opens ? target.sessionId : restored.selectedSessionId,
      activeView: "threads",
    };
  };
}

export function sidebarCollapsedPatch(collapsed: boolean): StatePatch {
  return (state) =>
    state.sidebarCollapsed === collapsed ? state : { ...state, sidebarCollapsed: collapsed };
}

export function workspaceCollapsedPatch(workspaceId: string, collapsed: boolean): StatePatch {
  return (state) => {
    if (state.collapsedWorkspaceIds.includes(workspaceId) === collapsed) {
      return state;
    }
    return {
      ...state,
      collapsedWorkspaceIds: collapsed
        ? [...state.collapsedWorkspaceIds, workspaceId]
        : state.collapsedWorkspaceIds.filter((id) => id !== workspaceId),
    };
  };
}

export function threadGroupingPatch(grouping: ThreadGrouping): StatePatch {
  return (state) =>
    state.threadGrouping === grouping ? state : { ...state, threadGrouping: grouping };
}
