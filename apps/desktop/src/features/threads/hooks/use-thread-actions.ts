import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import type { DesktopAppState, WorkspaceSessionTarget } from "../../../../contracts/desktop-state";
import type { PiDesktopApi } from "../../../../contracts/ipc";
import {
  nonCompletedBindingForSession,
  type ScheduledTaskRecord,
} from "../../../../contracts/scheduled-tasks";
import type { ScheduledEditorState } from "../../scheduled-tasks/scheduled-task-editor";
import {
  threadArchiveKey,
  threadPauseKey,
  threadPinKey,
  threadReadKey,
  threadRenameKey,
} from "../../../app/actions/action-keys";
import { sidebarCollapsedRequest } from "../../../app/actions/layout-toggles";
import {
  archiveSessionPatch,
  pinSessionPatch,
  renameSessionPatch,
  restoreSessionPatch,
  earlyPatch,
} from "../../../app/actions/state-patches";
import { nameChanges } from "../../../../contracts/client-core";
import {
  desktopActionTracker,
  logUnexpectedActionError,
  type RunStateAction,
  type StateActionRequest,
} from "../../../app/actions/use-desktop-actions";
import {
  buildThreadActions,
  type ThreadMenuAction,
  type ThreadActionHandlers,
  type ThreadActionSubject,
} from "../thread-actions";

interface UseThreadActionsParams {
  readonly api: PiDesktopApi | undefined;
  readonly runStateAction: RunStateAction;
  readonly snapshot: DesktopAppState | null;
  readonly scheduledTasks: readonly ScheduledTaskRecord[];
  readonly sidebarCollapsed: boolean;
  readonly openScheduledEditor: (editor: ScheduledEditorState) => void;
  /** Sends the open thread's debounced draft now, before an action can deselect that thread. */
  readonly flushComposerDraft: () => void;
}

/** Where a thread menu is open: a sidebar row's right-click menu, or the thread header. */
type OpenThreadMenu =
  { readonly surface: "sidebar"; readonly sessionId: string } | { readonly surface: "header" };

export interface ThreadMenuState {
  readonly platform: NodeJS.Platform;
  readonly openMenu: OpenThreadMenu | null;
  /** The thread of the open sidebar menu has a scheduled task. A data field so that memoized rows see the change and the open menu shows the right action. */
  readonly openMenuHasScheduledTask: boolean;
  readonly renameSessionId: string | null;
  readonly renameDraft: string;
  readonly setRenameDraft: Dispatch<SetStateAction<string>>;
  readonly menuWrapRef: RefObject<HTMLDivElement | null>;
  readonly renamePanelRef: RefObject<HTMLFormElement | null>;
  readonly openSidebarMenu: (sessionId: string) => void;
  readonly toggleHeaderMenu: () => void;
  readonly submitRename: (subject: ThreadActionSubject) => void;
  readonly cancelRename: () => void;
  /**
   * The shared action list every thread menu, shortcut and the command palette
   * use. Running an action closes any open thread menu first.
   */
  readonly actionsFor: (subject: ThreadActionSubject) => readonly ThreadMenuAction[];
  readonly archive: (target: WorkspaceSessionTarget) => void;
  readonly restore: (target: WorkspaceSessionTarget) => void;
  readonly setPinned: (target: WorkspaceSessionTarget, pinned: boolean) => void;
}

export function useThreadActions({
  api,
  runStateAction,
  snapshot,
  scheduledTasks,
  sidebarCollapsed,
  openScheduledEditor,
  flushComposerDraft,
}: UseThreadActionsParams): ThreadMenuState {
  const [openMenu, setOpenMenu] = useState<OpenThreadMenu | null>(null);
  const [renameSessionId, setRenameSessionId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const menuWrapRef = useRef<HTMLDivElement | null>(null);
  const renamePanelRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (!menuWrapRef.current?.contains(target) && !renamePanelRef.current?.contains(target)) {
        setOpenMenu(null);
        setRenameSessionId(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenMenu(null);
        setRenameSessionId(null);
      }
    };
    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const targetFor = (subject: ThreadActionSubject): WorkspaceSessionTarget => ({
    workspaceId: subject.workspaceId,
    sessionId: subject.session.id,
  });
  const start = (request: (desktopApi: PiDesktopApi) => StateActionRequest) => {
    if (!api) return;
    void runStateAction(request(api)).catch(logUnexpectedActionError);
  };
  // Archiving the open thread selects another one, which drops a draft still in its debounce.
  const archive = (target: WorkspaceSessionTarget) => {
    flushComposerDraft();
    start((desktopApi) => ({
      key: threadArchiveKey(target.workspaceId, target.sessionId),
      label: "Archiving...",
      optimistic: snapshot ? archiveSessionPatch(snapshot, target) : undefined,
      run: () => desktopApi.archiveSession(target),
    }));
  };
  const restore = (target: WorkspaceSessionTarget) =>
    start((desktopApi) => ({
      key: threadArchiveKey(target.workspaceId, target.sessionId),
      label: "Restoring...",
      optimistic: restoreSessionPatch(target),
      run: (release) => {
        release();
        return desktopApi.unarchiveSession(target);
      },
    }));
  const setPinned = (target: WorkspaceSessionTarget, pinned: boolean) =>
    start((desktopApi) => ({
      key: threadPinKey(target.workspaceId, target.sessionId),
      label: pinned ? "Pinning..." : "Unpinning...",
      run: () => desktopApi.setSessionPinned(target, pinned),
      optimistic: pinSessionPatch(target, pinned),
    }));

  const platform = api?.platform ?? "linux";
  const handlers: ThreadActionHandlers = {
    platform,
    hasScheduledTask: (subject) =>
      Boolean(nonCompletedBindingForSession(scheduledTasks, subject.session.id)),
    startRename: (subject) => {
      // The rename field lives in the sidebar row, so show the sidebar first.
      if (sidebarCollapsed) {
        if (api) {
          void runStateAction(sidebarCollapsedRequest(api, false)).catch(logUnexpectedActionError);
        }
      }
      setRenameSessionId(subject.session.id);
      setRenameDraft(subject.session.title);
    },
    setPinned: (subject, pinned) => setPinned(targetFor(subject), pinned),
    archive: (subject) => archive(targetFor(subject)),
    restore: (subject) => restore(targetFor(subject)),
    pause: (subject) => {
      const target = targetFor(subject);
      start((desktopApi) => ({
        key: threadPauseKey(target.workspaceId, target.sessionId),
        label: "Pausing...",
        run: () => desktopApi.pauseThread(target),
      }));
    },
    resume: (subject) => {
      const target = targetFor(subject);
      start((desktopApi) => ({
        key: threadPauseKey(target.workspaceId, target.sessionId),
        label: "Resuming...",
        run: () => desktopApi.resumeThread(target),
      }));
    },
    markRead: (subject) => {
      const target = targetFor(subject);
      start((desktopApi) => ({
        key: threadReadKey(target.workspaceId, target.sessionId),
        label: "Marking as read...",
        quiet: true,
        run: () => desktopApi.markSessionRead(target),
        optimistic: earlyPatch({
          kind: "markRead",
          thread: [target.workspaceId, target.sessionId],
        }),
      }));
    },
    openScheduledTask: (subject) => {
      const binding = nonCompletedBindingForSession(scheduledTasks, subject.session.id);
      openScheduledEditor(
        binding
          ? { mode: "edit", taskId: binding.id }
          : {
              mode: "create",
              prefill: {
                target: {
                  kind: "existing-thread",
                  workspaceId: subject.workspaceId,
                  sessionId: subject.session.id,
                },
              },
            },
      );
    },
    copySessionId: (subject) => {
      void navigator.clipboard.writeText(subject.session.id).catch((error: unknown) => {
        console.error("[renderer] navigator.clipboard.writeText failed", error);
      });
    },
  };

  const openMenuHasScheduledTask =
    openMenu?.surface === "sidebar" &&
    Boolean(nonCompletedBindingForSession(scheduledTasks, openMenu.sessionId));
  const current: ThreadMenuState = {
    platform,
    openMenu,
    openMenuHasScheduledTask,
    renameSessionId,
    renameDraft,
    setRenameDraft,
    menuWrapRef,
    renamePanelRef,
    openSidebarMenu: (sessionId) => {
      setRenameSessionId(null);
      setOpenMenu({ surface: "sidebar", sessionId });
    },
    toggleHeaderMenu: () => {
      setRenameSessionId(null);
      setOpenMenu((current) => (current?.surface === "header" ? null : { surface: "header" }));
    },
    submitRename: (subject) => {
      const nextTitle = renameDraft.trim();
      setRenameSessionId(null);
      setRenameDraft("");
      if (!nameChanges(subject.session.title, nextTitle)) return;
      const target = targetFor(subject);
      start((desktopApi) => ({
        key: threadRenameKey(target.workspaceId, target.sessionId),
        label: "Renaming...",
        run: () => desktopApi.renameSession(target, nextTitle),
        optimistic: renameSessionPatch(target, nextTitle),
      }));
    },
    cancelRename: () => {
      setRenameSessionId(null);
      setRenameDraft("");
    },
    actionsFor: (subject) =>
      buildThreadActions(subject, handlers).map((action) => ({
        ...action,
        run: () => {
          setOpenMenu(null);
          if (action.busyKey && desktopActionTracker.status(action.busyKey).phase === "pending") {
            return;
          }
          action.run();
        },
      })),
    archive,
    restore,
    setPinned,
  };
  const latest = useRef(current);
  latest.current = current;
  // Rows keep this object until a menu or rename changes; its functions call the latest ones.
  return useMemo<ThreadMenuState>(
    () => ({
      platform,
      openMenu,
      openMenuHasScheduledTask,
      renameSessionId,
      renameDraft,
      setRenameDraft,
      menuWrapRef,
      renamePanelRef,
      openSidebarMenu: (sessionId) => latest.current.openSidebarMenu(sessionId),
      toggleHeaderMenu: () => latest.current.toggleHeaderMenu(),
      submitRename: (subject) => latest.current.submitRename(subject),
      cancelRename: () => latest.current.cancelRename(),
      actionsFor: (subject) => latest.current.actionsFor(subject),
      archive: (target) => latest.current.archive(target),
      restore: (target) => latest.current.restore(target),
      setPinned: (target, pinned) => latest.current.setPinned(target, pinned),
    }),
    [platform, openMenu, openMenuHasScheduledTask, renameSessionId, renameDraft],
  );
}
