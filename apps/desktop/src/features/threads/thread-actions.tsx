import type { ReactNode } from "react";
import type { SessionRecord } from "../../../contracts/desktop-state";
import { formatShortcut } from "../../../contracts/ipc";
import { threadMenu, type ThreadMenuName } from "../../../contracts/thread-action-facts";
import {
  threadArchiveKey,
  threadPauseKey,
  threadPinKey,
  threadReadKey,
  threadRenameKey,
} from "../../app/actions/action-keys";
import { usePendingKeys } from "../../app/actions/use-desktop-actions";
import {
  ArchiveIcon,
  CheckIcon,
  ClockIcon,
  CopyIcon,
  PauseIcon,
  PencilIcon,
  PinIcon,
  PlayIcon,
  RestoreIcon,
} from "../../ui/icons";

/**
 * The one list of things a thread can do. The thread header menu, the sidebar
 * row's right-click menu and the command palette all render this list, so they
 * cannot drift apart.
 */
export type ThreadActionId =
  | "rename-thread"
  | "pin-thread"
  | "archive-thread"
  | "pause-thread"
  | "resume-thread"
  | "restore-thread"
  | "mark-read"
  | "scheduled-task"
  | "copy-session-id";

export interface ThreadMenuAction {
  readonly id: ThreadActionId;
  readonly title: string;
  readonly icon: ReactNode;
  readonly hint?: string;
  /** The tracker key of the request this action starts; the item is disabled while it is pending. */
  readonly busyKey?: string;
  readonly run: () => void;
}

/** The thread an action applies to. Sidebar entries and the open thread both fit. */
export interface ThreadActionSubject {
  readonly workspaceId: string;
  readonly session: SessionRecord;
  /** The thread is a task's worker or helper, which has no sidebar row to rename. */
  readonly taskMember?: boolean;
  /** The thread's worktree was removed: it is read-only and cannot be restored. */
  readonly worktreeRemoved?: boolean;
}

export interface ThreadActionHandlers {
  readonly platform: NodeJS.Platform;
  readonly hasScheduledTask: (subject: ThreadActionSubject) => boolean;
  readonly startRename: (subject: ThreadActionSubject) => void;
  readonly setPinned: (subject: ThreadActionSubject, pinned: boolean) => void;
  readonly archive: (subject: ThreadActionSubject) => void;
  readonly restore: (subject: ThreadActionSubject) => void;
  readonly pause: (subject: ThreadActionSubject) => void;
  readonly resume: (subject: ThreadActionSubject) => void;
  readonly markRead: (subject: ThreadActionSubject) => void;
  readonly openScheduledTask: (subject: ThreadActionSubject) => void;
  readonly copySessionId: (subject: ThreadActionSubject) => void;
}

export function renameThreadShortcut(platform: NodeJS.Platform): string {
  return formatShortcut(platform, "R", { shift: true });
}

export function archiveThreadShortcut(platform: NodeJS.Platform): string {
  return formatShortcut(platform, "A", { shift: true });
}

type MenuEntry = (subject: ThreadActionSubject, handlers: ThreadActionHandlers) => ThreadMenuAction;

const threadKey = (
  key: (workspaceId: string, sessionId: string) => string,
  { workspaceId, session }: ThreadActionSubject,
) => key(workspaceId, session.id);

const pinEntry =
  (pinned: boolean): MenuEntry =>
  (subject, handlers) => ({
    id: "pin-thread",
    title: pinned ? "Unpin thread" : "Pin thread",
    icon: <PinIcon filled={pinned} />,
    busyKey: threadKey(threadPinKey, subject),
    run: () => handlers.setPinned(subject, !pinned),
  });

const scheduledEntry =
  (title: string): MenuEntry =>
  (subject, handlers) => ({
    id: "scheduled-task",
    title,
    icon: <ClockIcon />,
    run: () => handlers.openScheduledTask(subject),
  });

const resumeEntry =
  (title: string): MenuEntry =>
  (subject, handlers) => ({
    id: "resume-thread",
    title,
    icon: <PlayIcon />,
    busyKey: threadKey(threadPauseKey, subject),
    run: () => handlers.resume(subject),
  });

/** What each entry that the core names shows and does. */
const MENU_ENTRIES: Record<ThreadMenuName, MenuEntry> = {
  rename: (subject, handlers) => ({
    id: "rename-thread",
    title: "Rename thread",
    icon: <PencilIcon />,
    hint: renameThreadShortcut(handlers.platform),
    busyKey: threadKey(threadRenameKey, subject),
    run: () => handlers.startRename(subject),
  }),
  restore: (subject, handlers) => ({
    id: "restore-thread",
    title: "Restore thread",
    icon: <RestoreIcon />,
    busyKey: threadKey(threadArchiveKey, subject),
    run: () => handlers.restore(subject),
  }),
  pin: pinEntry(false),
  unpin: pinEntry(true),
  archive: (subject, handlers) => ({
    id: "archive-thread",
    title: "Archive thread",
    icon: <ArchiveIcon />,
    hint: archiveThreadShortcut(handlers.platform),
    busyKey: threadKey(threadArchiveKey, subject),
    run: () => handlers.archive(subject),
  }),
  pause: (subject, handlers) => ({
    id: "pause-thread",
    title: "Pause thread",
    icon: <PauseIcon />,
    busyKey: threadKey(threadPauseKey, subject),
    run: () => handlers.pause(subject),
  }),
  resume: resumeEntry("Resume thread"),
  resumeAnyway: resumeEntry("Resume thread anyway"),
  markRead: (subject, handlers) => ({
    id: "mark-read",
    title: "Mark as read",
    icon: <CheckIcon />,
    busyKey: threadKey(threadReadKey, subject),
    run: () => handlers.markRead(subject),
  }),
  addScheduledTask: scheduledEntry("Add scheduled task…"),
  editScheduledTask: scheduledEntry("Edit scheduled task…"),
  copyId: (subject, handlers) => ({
    id: "copy-session-id",
    title: "Copy session ID",
    icon: <CopyIcon />,
    run: () => handlers.copySessionId(subject),
  }),
};

export function buildThreadActions(
  subject: ThreadActionSubject,
  handlers: ThreadActionHandlers,
): readonly ThreadMenuAction[] {
  const { session } = subject;
  return threadMenu({
    archived: Boolean(session.archivedAt),
    pinned: Boolean(session.pinnedAt),
    unseen: Boolean(session.hasUnseenUpdate),
    taskMember: Boolean(subject.taskMember),
    worktreeRemoved: Boolean(subject.worktreeRemoved),
    scheduled: handlers.hasScheduledTask(subject),
    session,
  }).map((name) => MENU_ENTRIES[name](subject, handlers));
}

interface ThreadActionsMenuProps {
  readonly actions: readonly ThreadMenuAction[];
  readonly className: string;
}

export function ThreadActionsMenu({ actions, className }: ThreadActionsMenuProps) {
  const busyKeys = actions.flatMap((action) => (action.busyKey ? [action.busyKey] : []));
  const pending = usePendingKeys(busyKeys);
  const isBusy = (action: ThreadMenuAction) =>
    action.busyKey !== undefined && pending.has(action.busyKey);
  return (
    <div className={`workspace-menu ${className}`} role="menu">
      {actions.map((action) => (
        <button
          key={action.id}
          className="workspace-menu__item"
          data-thread-action={action.id}
          disabled={isBusy(action)}
          type="button"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            action.run();
          }}
        >
          <span>{action.title}</span>
          {action.hint ? (
            <span className="workspace-menu__shortcut" aria-hidden="true">
              {action.hint}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
