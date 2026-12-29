import { archiveFamilyOf, selectionAfterArchive } from "../../../contracts/archive-family";
import {
  changeOf,
  editOf,
  type ThreadAction,
  type ThreadChange,
  type ThreadEdit,
} from "../../../contracts/thread-action-facts";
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

/** The typed texts and the click's pin time: what the core never holds. */
interface ChangeValues {
  readonly title?: string;
  readonly name?: string;
  readonly pinnedAt?: string;
}

/** The field of the app's own object that each answer of the core sets. */
const SESSION_FIELDS = {
  title: (_session, _edit, values) => ({ title: values.title! }),
  pin: (session, edit, values) => ({
    pinnedAt:
      edit.time === "keep" ? session.pinnedAt : edit.time === "new" ? values.pinnedAt : undefined,
  }),
  archivePending: () => ({ archivePending: true as const }),
  notArchived: () => ({ archivedAt: undefined }),
} satisfies Record<
  Exclude<ThreadEdit["set"], "projectName">,
  (session: SessionRecord, edit: ThreadEdit, values: ChangeValues) => Partial<SessionRecord>
>;

/** Applies what the core says a pending change does to a pushed state. */
function applyEdit(
  state: DesktopAppState,
  change: ThreadChange,
  edit: ThreadEdit,
  values: ChangeValues,
): DesktopAppState {
  let next = state;
  if (edit.set === "projectName") {
    next = patchWorkspace(change.project!, (workspace) => ({
      ...workspace,
      name: values.name!,
    }))(next);
  } else {
    const fields = SESSION_FIELDS[edit.set];
    for (const [workspaceId, sessionId] of change.threads) {
      next = patchSession({ workspaceId, sessionId }, (session) => ({
        ...session,
        ...fields(session, edit, values),
      }))(next);
    }
    if (edit.set === "pin") {
      const [workspaceId, sessionId] = change.threads[0]!;
      const key = `${workspaceId}:${sessionId}`;
      const others = next.pinnedSessionOrder.filter((entry) => entry !== key);
      next = { ...next, pinnedSessionOrder: edit.first ? [key, ...others] : others };
    }
  }
  if (!edit.selection) return next;
  return {
    ...(edit.clearComposer ? clearedThreadFields(next) : next),
    ...(edit.selection as Partial<DesktopAppState>),
  };
}

/** The early result of a change the core made at the click; it runs again on every pushed state. */
function changePatch(change: ThreadChange, values: ChangeValues = {}): StatePatch {
  return (state) => {
    const [workspaceId, sessionId] = change.threads[0] ?? [change.project, undefined];
    const workspace = state.workspaces.find((entry) => entry.id === workspaceId);
    const session = workspace?.sessions.find((entry) => entry.id === sessionId);
    const edit = editOf(change, state, {
      present: sessionId === undefined ? Boolean(workspace) : Boolean(session),
      pinned: session?.pinnedAt != null,
    });
    return edit ? applyEdit(state, change, edit, values) : state;
  };
}

/** The early result of an action, if it has one. */
export function earlyPatch(action: ThreadAction): StatePatch | undefined {
  const change = changeOf(action);
  return change ? changePatch(change) : undefined;
}

const threadOf = (target: WorkspaceSessionTarget) =>
  [target.workspaceId, target.sessionId] as const;

export function renameSessionPatch(target: WorkspaceSessionTarget, title: string): StatePatch {
  const change = changeOf({ kind: "renameThread", thread: threadOf(target) })!;
  return changePatch(change, { title });
}

/** Mirrors main: a pinned thread goes first in the pinned order. */
export function pinSessionPatch(target: WorkspaceSessionTarget, pinned: boolean): StatePatch {
  const change = changeOf({ kind: "pin", thread: threadOf(target), pinned })!;
  return changePatch(change, { pinnedAt: new Date().toISOString() });
}

export function renameWorkspacePatch(workspaceId: string, name: string): StatePatch {
  const change = changeOf({ kind: "renameProject", project: workspaceId })!;
  return changePatch(change, { name });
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
  const change = changeOf({
    kind: "archive",
    threads: [target, ...family].map(threadOf),
    before: {
      selectedWorkspaceId: state.selectedWorkspaceId,
      selectedSessionId: state.selectedSessionId,
      activeView: state.activeView,
    },
    next: selectionAfterArchive(state, target, family),
  })!;
  return changePatch(change);
}

/** Mirrors main's restore: the thread is no longer archived, and it opens when the project has none open. */
export function restoreSessionPatch(target: WorkspaceSessionTarget): StatePatch {
  const change = changeOf({ kind: "restore", thread: threadOf(target) })!;
  return changePatch(change);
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
