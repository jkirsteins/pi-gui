import type {
  AppView,
  DesktopAppState,
  SessionRecord,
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
  const setPinnedAt = patchSession(target, (session) => ({
    ...session,
    pinnedAt: pinned ? (session.pinnedAt ?? new Date().toISOString()) : undefined,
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
