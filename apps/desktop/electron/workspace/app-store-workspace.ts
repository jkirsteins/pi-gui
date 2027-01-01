import { realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { sessionKey } from "@pi-gui/session-driver";
import { section } from "../diagnostics/lag-probe-active";
import type { RuntimeDriver } from "../runtime/runtime-driver";
import type { JsonCatalogStore } from "@pi-gui/catalogs/node";
import type {
  SessionModelSelection,
  CreateSessionOptions,
  ExtensionFlagValues,
  SessionConfig,
  SessionRef,
  SessionSnapshot,
  WorkspaceRef,
} from "@pi-gui/session-driver";
import type {
  WorkspaceRecord,
  CreateProjectInput,
  CreateSessionInput,
  DesktopAppState,
  ForkThreadInput,
  RemoveWorktreeInput,
  StartThreadInput,
  ComposerAttachment,
  WorkspaceSessionTarget,
} from "../../contracts/desktop-state";
import { toSessionRef } from "../application/app-store-utils";
import type { RefreshStateOptions } from "../application/refresh-state-options";
import {
  archiveFamilyOf,
  descendantThreads,
  selectionAfterHeldArchive,
  type ArchiveFamilyState,
} from "../../contracts/archive-family";
import type { GitWorktreeManager } from "../platform/worktrees/worktree-manager";
import { NEW_THREAD_PLACEHOLDER_TITLE } from "../conversation/thread-title-constants";
import type { PendingAutoTitle } from "../conversation/session-state-map";
import { createNewProject } from "./new-project";
import * as worktree from "./app-store-worktree";
import type { ThreadStartRecord } from "../../contracts/thread-start";
import type { ResolvedExtensionFlags } from "./extension-flags";

export type WorkspaceStateView = ArchiveFamilyState;

type WorkspaceDriver = Pick<
  RuntimeDriver,
  | "archiveSession"
  | "archiveSessionIfIdle"
  | "closeSession"
  | "createSession"
  | "forkSession"
  | "generateThreadTitle"
  | "removeWorkspace"
  | "renameSession"
  | "renameWorkspace"
  | "syncWorkspace"
  | "unarchiveSession"
  | "validateForkSession"
>;

export interface WorkspaceOwnerHost {
  readonly driver: WorkspaceDriver;
  readonly catalogStore: JsonCatalogStore;
  readonly worktreeManager: GitWorktreeManager;
  readonly worktreeRoot: string;
  readonly isAppWorktreePath: (path: string) => Promise<boolean>;
  initialize(): Promise<void>;
  whileRemovingWorkspace<T>(workspaceId: string, remove: () => Promise<T>): Promise<T>;
  workspaceState(): WorkspaceStateView;
  setActiveSession(sessionRef: SessionRef): void;
  /** Sets the draft of a thread no window has opened yet. */
  seedComposerDraft(sessionRef: SessionRef, draft: string): void;
  seedSession(snapshot: SessionSnapshot): void;
  unpinSession(sessionRef: SessionRef): void;
  readonly workspaceIcons: {
    detect(workspaceId: string): Promise<void>;
    hide(workspaceId: string): Promise<void>;
  };
  refreshState(options?: RefreshStateOptions): Promise<DesktopAppState>;
  /** The disk level; a start that begins while it is "critical" waits first. */
  diskLevel(): "normal" | "low" | "critical";
  /** Resolves when the disk level is no longer critical. */
  waitForDiskSpace(): Promise<void>;
  setNewProjectBaseFolder(path: string): void;
  /** Adds or replaces a starting thread. */
  putThreadStart(record: ThreadStartRecord): void;
  removeThreadStart(id: string): void;
  /** Opens the real thread in each window that shows the starting thread. */
  handOverThreadStart(id: string, ref: SessionRef): Promise<void>;
  ensureSessionSubscription(sessionRef: SessionRef): Promise<void>;
  /** Selects the starting thread in the calling window. */
  showThreadStart(id: string): Promise<DesktopAppState>;
  emit(): DesktopAppState;
  /** Records a worktree made together with its owner thread. */
  recordWorktree(entry: {
    readonly path: string;
    readonly branchName: string;
    readonly projectPath: string;
    readonly owner: SessionRef;
  }): Promise<void>;
  /** The thread's worktree was removed after its owner was archived. */
  isInRemovedWorktree(sessionRef: SessionRef): boolean;
  /** Runs the slow part of an action outside the app-wide action queue, in order per lane. */
  runSlowStep<T>(lane: string, work: () => Promise<T>): Promise<T>;
  /** Marks a thread whose archive has started, so the workflow loop counts it as archived. */
  beginArchiving(sessionRef: SessionRef): void;
  markArchiving(target: WorkspaceSessionTarget, family: readonly WorkspaceSessionTarget[]): void;
  /** Drops the mark of a Done-path archive that waits for the lead's run to end. */
  clearArchivePending(target: WorkspaceSessionTarget): void;
  noteArchived(threads: readonly SessionRef[]): void;
  endArchiving(sessionRef: SessionRef): void;
  /** Called after a thread's archive write: removes the worktree it owns, if any. */
  retireOwnedWorktree(sessionRef: SessionRef): void;
  /** Whether archiving the thread removes folders of its own: a worktree and its scratch folder. */
  ownsTaskFolders(sessionRef: SessionRef): boolean;
  /**
   * Closes the task of a thread that owns task folders: one turn to clean up, which ends by itself
   * or when its time is up, then the task's report. Does nothing for any other thread.
   */
  closeTask(sessionRef: SessionRef): Promise<void>;
  /** Starts that turn behind the caller. True while it is going; false when there is none to wait for. */
  beginClosingTurn(sessionRef: SessionRef): boolean;
  withError(error: unknown): Promise<DesktopAppState>;
  withErrorHandling(fn: () => Promise<DesktopAppState>): Promise<DesktopAppState>;
  selectSessionFast(target: WorkspaceSessionTarget): Promise<DesktopAppState>;
  workspaceRefFromState(workspaceId: string): WorkspaceRef | undefined;
  selectedSessionRef(): SessionRef | undefined;
  sessionFromState(
    sessionRef: SessionRef,
  ):
    | { archivedAt?: string; updatedAt: string; title: string; status: string; preview?: string }
    | undefined;
  ensureSessionReady(sessionRef: SessionRef): Promise<SessionSnapshot | undefined>;
  cancelPendingDialogsForSession(
    sessionRef: SessionRef,
    options?: { readonly questions?: boolean },
  ): Promise<void>;
  /**
   * Runs the Stop button's steps for a thread that is running or has queued messages.
   * `dropNotice` forgets the completion notice its parent would get for the stopped run.
   */
  stopThreadRunIfBusy(
    sessionRef: SessionRef,
    options?: { readonly dropNotice?: boolean },
  ): Promise<void>;
  /** Deletes the scheduled tasks that target or were created by these threads, recording no error. */
  deleteScheduledTasksOfThreads(threads: readonly SessionRef[]): Promise<void>;
  clearPendingAutoTitle(sessionRef: SessionRef): void;
  /** Ends the wait of a sidebar quick answer for a thread that is now archived. */
  settleQuickAnswer(sessionRef: SessionRef): void;
  updateSessionConfig(sessionRef: SessionRef, config: SessionConfig | undefined): void;
  noteSessionCreated(sessionRef: SessionRef): void;
  buildCreateSessionOptions(
    workspaceId: string,
    folder?: string,
  ): Promise<CreateSessionOptions | undefined>;
  /** The model a new lifecycle role thread of the project starts on, if it has one. */
  roleStartModel(
    workspaceId: string,
    workspace: Pick<WorkspaceRecord, "kind" | "usesOpenSpec" | "freeform">,
    folder?: string,
  ): Promise<SessionModelSelection | undefined>;
  /** Check a new thread's flag choices against the flags this workspace's extensions registered. */
  resolveExtensionFlags(
    workspaceId: string,
    requested: ExtensionFlagValues | undefined,
  ): Promise<ResolvedExtensionFlags>;
  extensionFlagsForSession(sessionRef: SessionRef): ExtensionFlagValues | undefined;
  isBuiltinExtensionEnabled(name: string): boolean;
  /** Record what a thread's pi session started with and, when chosen in New thread, the workspace's next defaults. */
  recordExtensionFlags(
    sessionRef: SessionRef,
    applied: ExtensionFlagValues,
    workspaceDefaults?: { readonly workspaceId: string; readonly chosen: ExtensionFlagValues },
  ): void;
  reloadTranscriptFromDriver(sessionRef: SessionRef): Promise<void>;
  setPendingAutoTitle(sessionRef: SessionRef, pending: PendingAutoTitle): void;
  getPendingAutoTitle(sessionRef: SessionRef): PendingAutoTitle | undefined;
  sendMessageToSession(
    sessionRef: SessionRef,
    text: string,
    attachments: readonly ComposerAttachment[],
    options?: {
      readonly rollbackOptimisticMessageOnError?: boolean;
      readonly onDispatched?: () => void;
    },
  ): Promise<void>;
  /** The composer's path: at the critical disk level it queues the message for the turn gate to hold. */
  submitComposerToSession(
    sessionRef: SessionRef,
    text: string,
    attachments: readonly ComposerAttachment[],
    options: {
      readonly startedBy?: "user";
      readonly userSubmit?: true;
      readonly allowCommands: false;
    },
  ): Promise<DesktopAppState>;
}

export interface WorkspaceOwner {
  addWorkspace(path: string): Promise<DesktopAppState>;
  renameWorkspace(workspaceId: string, displayName: string): Promise<DesktopAppState>;
  removeWorkspace(workspaceId: string): Promise<DesktopAppState>;
  hideWorkspaceIcon(workspaceId: string): Promise<DesktopAppState>;
  detectWorkspaceIcon(workspaceId: string): Promise<DesktopAppState>;
  selectWorkspace(workspaceId: string): Promise<DesktopAppState>;
  selectSession(target: WorkspaceSessionTarget): Promise<DesktopAppState>;
  renameSession(target: WorkspaceSessionTarget, title: string): Promise<DesktopAppState>;
  archiveSession(target: WorkspaceSessionTarget): Promise<DesktopAppState>;
  /** Archives every thread `lead` started, children first, leaving `lead` and the selection alone. */
  archiveDescendants(lead: WorkspaceSessionTarget): Promise<void>;
  /**
   * Archives a finished lead's workers, then the lead only if it is idle. Never stops a run; throws
   * on failure. False when the lead's closing turn was started instead: ask again once it is idle.
   * With `wait` it waits for that turn and always archives.
   */
  archiveFinishedLead(lead: SessionRef, options?: { readonly wait?: boolean }): Promise<boolean>;
  /** Archives only if the driver confirms nothing is in flight; throws instead of reporting. */
  archiveIdleSession(sessionRef: SessionRef): Promise<DesktopAppState>;
  unarchiveSession(target: WorkspaceSessionTarget): Promise<DesktopAppState>;
  createSession(input: CreateSessionInput): Promise<DesktopAppState>;
  removeWorktree(input: RemoveWorktreeInput): Promise<DesktopAppState>;
  startThread(input: StartThreadInput): Promise<DesktopAppState>;
  startThreadFromPhone(input: StartThreadInput): Promise<SessionRef>;
  createProject(input: CreateProjectInput): Promise<SessionRef>;
  startWorktreeThread: (input: {
    readonly rootWorkspaceId: string;
    readonly title: string;
    readonly environment?: "worktree" | "local";
    readonly startPoint?: string;
    readonly appFlags?: ExtensionFlagValues;
    readonly freeform?: boolean;
    readonly onCreated?: (ref: SessionRef) => void;
  }) => Promise<{ readonly ref: SessionRef; readonly path: string }>;
  forkThread(input: ForkThreadInput): Promise<DesktopAppState>;
  reconcileWorktrees(): Promise<void>;
  tieLeftoverWorktreeEntries(): Promise<number>;
  tieUnlistedWorktreeEntries(
    workspaces: Parameters<typeof worktree.tieUnlistedWorktreeEntries>[1],
    worktrees: Parameters<typeof worktree.tieUnlistedWorktreeEntries>[2],
  ): Promise<boolean>;
  syncAndListWorktrees(
    workspaces: Parameters<typeof worktree.syncAndListWorktrees>[1],
  ): ReturnType<typeof worktree.syncAndListWorktrees>;
}

export function createWorkspaceOwner(store: WorkspaceOwnerHost): WorkspaceOwner {
  return {
    addWorkspace: (path) => addWorkspace(store, path),
    renameWorkspace: (workspaceId, displayName) => renameWorkspace(store, workspaceId, displayName),
    removeWorkspace: (workspaceId) => removeWorkspace(store, workspaceId),
    hideWorkspaceIcon: (workspaceId) =>
      changeWorkspaceIcon(store, store.workspaceIcons.hide, workspaceId),
    detectWorkspaceIcon: (workspaceId) =>
      changeWorkspaceIcon(store, store.workspaceIcons.detect, workspaceId),
    selectWorkspace: (workspaceId) => selectWorkspace(store, workspaceId),
    selectSession: (target) => selectSession(store, target),
    renameSession: (target, title) => renameSession(store, target, title),
    archiveSession: (target) => archiveSession(store, target),
    archiveDescendants: (lead) => archiveDescendants(store, lead),
    archiveFinishedLead: async (lead, options) => {
      // The workflow loop must not wait for a turn: a later pass archives the lead.
      if (!options?.wait && store.beginClosingTurn(lead)) return false;
      await archiveDescendants(store, lead);
      await archiveIdleSession(store, lead);
      return true;
    },
    archiveIdleSession: (sessionRef) => archiveIdleSession(store, sessionRef),
    unarchiveSession: (target) => unarchiveSession(store, target),
    createSession: (input) => createSession(store, input),
    removeWorktree: (input) => worktree.removeWorktree(store, input),
    startThread: (input) => worktree.startThread(store, input),
    startThreadFromPhone: (input) => worktree.startThreadFromPhone(store, input),
    createProject: (input) => createNewProject(store, input),
    startWorktreeThread: (input) => worktree.startWorktreeThread(store, input),
    forkThread: (input) => worktree.forkThread(store, input),
    reconcileWorktrees: () => worktree.reconcileWorktrees(store),
    tieLeftoverWorktreeEntries: () => worktree.tieLeftoverWorktreeEntries(store),
    tieUnlistedWorktreeEntries: (workspaces, worktrees) =>
      worktree.tieUnlistedWorktreeEntries(store, workspaces, worktrees),
    syncAndListWorktrees: (workspaces) =>
      section("workspace.sync", () => worktree.syncAndListWorktrees(store, workspaces)),
  };
}

export function fallbackSelectionAfterWorkspaceRemoval(
  state: WorkspaceStateView,
  removedWorkspaceId: string,
): RefreshStateOptions {
  const remaining = state.workspaces.filter((workspace) => workspace.id !== removedWorkspaceId);
  const nextWorkspace = remaining[0];
  return {
    selectedWorkspaceId: nextWorkspace?.id,
    selectedSessionId: nextWorkspace?.sessions[0]?.id,
    composerDraft: "",
    clearLastError: true,
  };
}

export async function addWorkspace(
  store: WorkspaceOwnerHost,
  path: string,
): Promise<DesktopAppState> {
  await store.initialize();
  const normalizedPath = path.trim();
  if (!normalizedPath) {
    return store.emit();
  }
  const state = store.workspaceState();

  // The catalog stores real paths, so a symlink to a known folder finds it.
  const canonicalPath = await realpath(resolve(normalizedPath)).catch(() => normalizedPath);
  const existing = state.workspaces.find((workspace) => workspace.path === canonicalPath);
  if (existing) {
    return store.refreshState({
      selectedWorkspaceId: existing.id,
      selectedSessionId: state.selectedSessionId,
      clearLastError: true,
      refreshWorktrees: true,
    });
  }

  return store.withErrorHandling(async () => {
    const synced = await store.driver.syncWorkspace(normalizedPath);
    const firstSession = synced.sessions[0];
    if (firstSession) {
      await store.ensureSessionReady(firstSession.sessionRef);
    }

    return store.refreshState({
      selectedWorkspaceId: synced.workspace.workspaceId,
      selectedSessionId: firstSession?.sessionRef.sessionId ?? "",
      composerDraft: "",
      clearLastError: true,
      refreshWorktrees: true,
    });
  });
}

async function renameWorkspace(
  store: WorkspaceOwnerHost,
  workspaceId: string,
  displayName: string,
): Promise<DesktopAppState> {
  await store.initialize();
  const nextName = displayName.trim();
  if (!nextName) {
    return store.withError("Workspace name cannot be empty.");
  }

  return store.withErrorHandling(async () => {
    await store.driver.renameWorkspace(workspaceId, nextName);
    const state = store.workspaceState();
    return store.refreshState({
      selectedWorkspaceId: state.selectedWorkspaceId,
      selectedSessionId: state.selectedSessionId,
      clearLastError: true,
    });
  });
}

async function removeWorkspace(
  store: WorkspaceOwnerHost,
  workspaceId: string,
): Promise<DesktopAppState> {
  await store.initialize();

  return store.withErrorHandling(() =>
    store.whileRemovingWorkspace(workspaceId, async () => {
      await store.driver.removeWorkspace(workspaceId);
      return store.refreshState(
        fallbackSelectionAfterWorkspaceRemoval(store.workspaceState(), workspaceId),
      );
    }),
  );
}

async function changeWorkspaceIcon(
  store: WorkspaceOwnerHost,
  change: (workspaceId: string) => Promise<void>,
  workspaceId: string,
): Promise<DesktopAppState> {
  await store.initialize();
  return store.withErrorHandling(async () => {
    await change(workspaceId);
    return store.refreshState({ clearLastError: true });
  });
}

async function selectWorkspace(
  store: WorkspaceOwnerHost,
  workspaceId: string,
): Promise<DesktopAppState> {
  await store.initialize();
  const state = store.workspaceState();
  const workspace = state.workspaces.find((entry) => entry.id === workspaceId);
  if (!workspace) {
    return store.emit();
  }

  const currentSessionRef = store.selectedSessionRef();
  if (currentSessionRef && currentSessionRef.workspaceId !== workspaceId) {
    await store.cancelPendingDialogsForSession(currentSessionRef);
  }

  return store.refreshState({
    selectedWorkspaceId: workspaceId,
    selectedSessionId: state.selectedWorkspaceId === workspaceId ? state.selectedSessionId : "",
    clearLastError: true,
    refreshWorktrees: true,
    activeView: "threads",
  });
}

async function selectSession(
  store: WorkspaceOwnerHost,
  target: WorkspaceSessionTarget,
): Promise<DesktopAppState> {
  await store.initialize();
  const currentSessionRef = store.selectedSessionRef();
  if (
    currentSessionRef &&
    (currentSessionRef.workspaceId !== target.workspaceId ||
      currentSessionRef.sessionId !== target.sessionId)
  ) {
    await store.cancelPendingDialogsForSession(currentSessionRef);
  }

  return store.selectSessionFast(target);
}

async function renameSession(
  store: WorkspaceOwnerHost,
  target: WorkspaceSessionTarget,
  title: string,
): Promise<DesktopAppState> {
  await store.initialize();
  const nextTitle = title.trim();
  if (!nextTitle) {
    return store.withError("Thread title cannot be empty.");
  }

  return store.withErrorHandling(async () => {
    const sessionRef = toSessionRef(target);
    if (!store.sessionFromState(sessionRef)) {
      return store.withError(`Unknown session: ${target.workspaceId}:${target.sessionId}`);
    }
    store.clearPendingAutoTitle(sessionRef);
    await store.driver.renameSession(sessionRef, nextTitle);
    const state = store.workspaceState();
    return store.refreshState({
      selectedWorkspaceId: state.selectedWorkspaceId,
      selectedSessionId: state.selectedSessionId,
      clearLastError: true,
    });
  });
}

async function archiveSession(
  store: WorkspaceOwnerHost,
  target: WorkspaceSessionTarget,
): Promise<DesktopAppState> {
  await store.initialize();

  return store.withErrorHandling(async () => {
    // Nothing may be awaited between this mark and the snapshot below.
    store.beginArchiving(target);
    try {
      // Archiving a thread archives the threads it started too. Children go first, so a failure
      // part-way leaves the parent in place to try again.
      const before = store.workspaceState();
      // An epic workflow thread's subtask leads and their workers go too, so each lead's worktree is removed.
      const children = archiveFamilyOf(before, target);
      const viewBefore = {
        selectedWorkspaceId: before.selectedWorkspaceId ?? "",
        selectedSessionId: before.selectedSessionId ?? "",
        selectedStartId: before.selectedStartId ?? "",
        activeView: before.activeView,
      };
      store.markArchiving(target, [...children]);
      const archived: SessionRef[] = [];
      const refresh = async (options?: RefreshStateOptions) => {
        try {
          return await store.refreshState(options);
        } catch (error) {
          store.noteArchived(archived);
          throw error;
        }
      };
      try {
        await store.runSlowStep(target.workspaceId, () =>
          archiveThreads(store, [...[...children].reverse(), target], target, archived),
        );
      } catch (error) {
        // Publishes what was archived before the mark goes, so no archived thread looks active.
        await refresh().catch((refreshError: unknown) => {
          console.error("[app-store] refreshing after a failed archive failed", refreshError);
        });
        throw error;
      }
      const selection = selectionAfterHeldArchive(
        viewBefore,
        store.workspaceState(),
        target,
        children,
      );
      return await refresh({ ...selection, clearLastError: true });
    } finally {
      store.clearArchivePending(target);
      store.endArchiving(target);
    }
  });
}

/**
 * The closing step of every archive. A thread that owns task folders gets one turn to stop what
 * its task started, while the folders still exist. Every run of the family stops first, so that
 * nothing starts again behind the closing turn.
 */
async function closeTasks(
  store: WorkspaceOwnerHost,
  threads: readonly WorkspaceSessionTarget[],
  notified?: WorkspaceSessionTarget,
): Promise<void> {
  const owners = threads.map(toSessionRef).filter((ref) => store.ownsTaskFolders(ref));
  if (owners.length === 0) return;
  for (const thread of threads) {
    const sessionRef = toSessionRef(thread);
    await store.stopThreadRunIfBusy(sessionRef, { dropNotice: thread !== notified });
    await store.cancelPendingDialogsForSession(sessionRef, { questions: true });
  }
  for (const owner of owners) await store.closeTask(owner);
}

// Nothing in an archived thread keeps going: its run stops, its queue is dropped and its
// scheduled tasks are deleted. A thread other than `notified` is owed no notice that its run was stopped.
async function archiveThreads(
  store: WorkspaceOwnerHost,
  threads: readonly WorkspaceSessionTarget[],
  notified?: WorkspaceSessionTarget,
  archived: SessionRef[] = [],
): Promise<void> {
  await closeTasks(store, threads, notified);
  try {
    for (const thread of threads) {
      const sessionRef = toSessionRef(thread);
      store.clearPendingAutoTitle(sessionRef);
      store.unpinSession(sessionRef);
      await store.stopThreadRunIfBusy(sessionRef, { dropNotice: thread !== notified });
      await store.cancelPendingDialogsForSession(sessionRef, { questions: true });
      await store.driver.archiveSession(sessionRef);
      store.retireOwnedWorktree(sessionRef);
      store.settleQuickAnswer(sessionRef);
      archived.push(sessionRef);
    }
  } finally {
    await store.deleteScheduledTasksOfThreads(archived);
  }
}

async function archiveDescendants(
  store: WorkspaceOwnerHost,
  lead: WorkspaceSessionTarget,
): Promise<void> {
  const state = store.workspaceState();
  const isOpen = (thread: WorkspaceSessionTarget) =>
    state.workspaces
      .find((workspace) => workspace.id === thread.workspaceId)
      ?.sessions.some((session) => session.id === thread.sessionId && !session.archivedAt) ?? false;
  const workers = descendantThreads(state.childThreadLinks ?? [], lead).filter(isOpen);
  await archiveThreads(store, workers.reverse());
}

async function archiveIdleSession(
  store: WorkspaceOwnerHost,
  sessionRef: SessionRef,
): Promise<DesktopAppState> {
  await store.initialize();
  // A busy thread gets no closing turn here: the guarded write below refuses its archive.
  await store.closeTask(sessionRef);
  // The guarded write comes first: a refused archive leaves pins and titles alone.
  // An agent asked for this, so the user's selection stays where it is.
  await store.driver.archiveSessionIfIdle(sessionRef);
  store.retireOwnedWorktree(sessionRef);
  await store.deleteScheduledTasksOfThreads([sessionRef]);
  store.clearPendingAutoTitle(sessionRef);
  store.unpinSession(sessionRef);
  return store.refreshState();
}

async function unarchiveSession(
  store: WorkspaceOwnerHost,
  target: WorkspaceSessionTarget,
): Promise<DesktopAppState> {
  await store.initialize();

  return store.withErrorHandling(async () => {
    const sessionRef = toSessionRef(target);
    if (store.isInRemovedWorktree(sessionRef)) {
      throw new Error("This thread's worktree was removed, so the thread cannot be restored.");
    }
    store.clearPendingAutoTitle(sessionRef);
    await store.driver.unarchiveSession(sessionRef);
    const state = store.workspaceState();
    return store.refreshState({
      selectedWorkspaceId: state.selectedWorkspaceId,
      selectedSessionId:
        state.selectedWorkspaceId === target.workspaceId && !state.selectedSessionId
          ? target.sessionId
          : state.selectedSessionId,
      clearLastError: true,
      activeView: "threads",
    });
  });
}

async function createSession(
  store: WorkspaceOwnerHost,
  input: CreateSessionInput,
): Promise<DesktopAppState> {
  await store.initialize();
  const ws = store.workspaceRefFromState(input.workspaceId);
  if (!ws) {
    return store.withError(`Unknown workspace: ${input.workspaceId}`);
  }

  return store.withErrorHandling(async () => {
    const createOptions = await store.buildCreateSessionOptions(input.workspaceId);
    const snapshot = await store.driver.createSession(ws, {
      ...createOptions,
      title: input.title?.trim() || NEW_THREAD_PLACEHOLDER_TITLE,
    });
    store.seedSession(snapshot);
    store.setActiveSession(snapshot.ref);
    return store.refreshState({
      selectedWorkspaceId: snapshot.ref.workspaceId,
      selectedSessionId: snapshot.ref.sessionId,
      composerDraft: "",
      clearLastError: true,
      activeView: "threads",
    });
  });
}
