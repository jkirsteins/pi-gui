import { archiveFamilyOf, selectionAfterArchive } from "../../../contracts/archive-family";
import {
  changeOf,
  editOf,
  removalOf,
  type ListAction,
  applyOrderEdit,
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
  /** The click's time, for a run that is archived. */
  readonly archivedAt?: string;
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
  read: () => ({ hasUnseenUpdate: false }),
} satisfies Record<
  "title" | "pin" | "archivePending" | "notArchived" | "read",
  (session: SessionRecord, edit: ThreadEdit, values: ChangeValues) => Partial<SessionRecord>
>;

type Apply = (
  state: DesktopAppState,
  change: ThreadChange,
  edit: ThreadEdit,
  values: ChangeValues,
) => DesktopAppState;

const patchThreads =
  (set: keyof typeof SESSION_FIELDS): Apply =>
  (state, change, edit, values) => {
    let next = state;
    for (const [workspaceId, sessionId] of change.threads) {
      next = patchSession({ workspaceId, sessionId }, (session) => ({
        ...session,
        ...SESSION_FIELDS[set](session, edit, values),
      }))(next);
    }
    return next;
  };

const patchItem = <Item extends { readonly id: string }>(
  items: readonly Item[],
  id: string | undefined,
  fields: Partial<Item>,
) => items.map((item) => (item.id === id ? { ...item, ...fields } : item));

const patchRun = (
  state: DesktopAppState,
  change: ThreadChange,
  fields: Partial<DesktopAppState["scriptRuns"][number]>,
) => ({ ...state, scriptRuns: patchItem(state.scriptRuns, change.item, fields) });

const patchTask = (
  state: DesktopAppState,
  change: ThreadChange,
  fields: Partial<DesktopAppState["scheduledTasks"][number]>,
) => ({ ...state, scheduledTasks: patchItem(state.scheduledTasks, change.item, fields) });

/** Where each answer of the core is applied. */
const APPLY: Record<ThreadEdit["set"], Apply> = {
  title: patchThreads("title"),
  archivePending: patchThreads("archivePending"),
  notArchived: patchThreads("notArchived"),
  read: patchThreads("read"),
  pin: (state, change, edit, values) => {
    const next = patchThreads("pin")(state, change, edit, values);
    return { ...next, pinnedSessionOrder: applyOrderEdit(next.pinnedSessionOrder, edit.order!) };
  },
  projectName: (state, change, _edit, values) =>
    patchWorkspace(change.project!, (workspace) => ({ ...workspace, name: values.name! }))(state),
  removed: (state, change) => ({
    ...state,
    workspaces: state.workspaces.filter((entry) => !change.folders!.includes(entry.id)),
  }),
  runArchived: (state, change, _edit, values) =>
    patchRun(state, change, { archivedAt: values.archivedAt }),
  runRestored: (state, change) => patchRun(state, change, { archivedAt: undefined }),
  taskPaused: (state, change) =>
    patchTask(state, change, { status: "paused", nextRunAt: undefined }),
  taskResumed: (state, change) =>
    patchTask(state, change, { status: "active", nextRunAt: undefined }),
  taskGone: (state, change) => ({
    ...state,
    scheduledTasks: state.scheduledTasks.filter((task) => task.id !== change.item),
  }),
};

/** Applies what the core says a pending change does to a pushed state. */
function applyEdit(
  state: DesktopAppState,
  change: ThreadChange,
  edit: ThreadEdit,
  values: ChangeValues,
): DesktopAppState {
  const next = APPLY[edit.set](state, change, edit, values);
  if (!edit.selection) return next;
  return {
    ...(edit.clearComposer ? clearedThreadFields(next) : next),
    ...(edit.selection as Partial<DesktopAppState>),
  };
}

/** Whether the thread, project, run or task the change names is in the state. */
function presence(state: DesktopAppState, change: ThreadChange) {
  const [workspaceId, sessionId] = change.threads[0] ?? [change.project, undefined];
  const workspace = state.workspaces.find((entry) => entry.id === workspaceId);
  const session = workspace?.sessions.find((entry) => entry.id === sessionId);
  const items = [...state.scriptRuns, ...state.scheduledTasks];
  const named = [
    items.some((entry) => entry.id === change.item),
    Boolean(sessionId === undefined ? workspace : session),
  ];
  return { present: named.includes(true), pinned: session?.pinnedAt != null };
}

/** The early result of a change the core made at the click; it runs again on every pushed state. */
function changePatch(change: ThreadChange, values: ChangeValues = {}): StatePatch {
  return (state) => {
    const edit = editOf(change, state, presence(state, change));
    return edit ? applyEdit(state, change, edit, values) : state;
  };
}

/** The early result of an action, if it has one. */
export function earlyPatch(action: ListAction): StatePatch | undefined {
  const change = changeOf(action);
  return change ? changePatch(change, { archivedAt: new Date().toISOString() }) : undefined;
}

const REMOVALS = { project: "removeProject", worktree: "removeWorktree" } as const;

/** The early result of removing a project or worktree, worked out from the state at the click. */
export function removalPatch(
  state: DesktopAppState,
  remove: "project" | "worktree",
  folder: string,
): StatePatch | undefined {
  const removal = removalOf(state, remove, folder);
  return removal ? earlyPatch({ kind: REMOVALS[remove], removal }) : undefined;
}

const TASK_STATUS_ACTIONS = { active: "resumeTask", paused: "pauseTask" } as const;

export const taskStatusPatch = (task: string, status: keyof typeof TASK_STATUS_ACTIONS) =>
  earlyPatch({ kind: TASK_STATUS_ACTIONS[status], task });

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
    startedQueuedMessages: undefined,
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
