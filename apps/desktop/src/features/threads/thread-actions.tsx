import type { ReactNode } from "react";
import type { SessionRecord } from "../../../contracts/desktop-state";
import { formatShortcut } from "../../../contracts/ipc";
import {
  threadArchiveKey,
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
  PencilIcon,
  PinIcon,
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

export function buildThreadActions(
  subject: ThreadActionSubject,
  handlers: ThreadActionHandlers,
): readonly ThreadMenuAction[] {
  const { session } = subject;
  const archived = Boolean(session.archivedAt);
  const pinned = Boolean(session.pinnedAt);
  const id = { workspace: subject.workspaceId, session: session.id };
  const actions: ThreadMenuAction[] = subject.taskMember
    ? []
    : [
        {
          id: "rename-thread",
          title: "Rename thread",
          icon: <PencilIcon />,
          hint: renameThreadShortcut(handlers.platform),
          busyKey: threadRenameKey(id.workspace, id.session),
          run: () => handlers.startRename(subject),
        },
      ];
  if (archived) {
    if (!subject.worktreeRemoved)
      actions.push({
        id: "restore-thread",
        title: "Restore thread",
        icon: <RestoreIcon />,
        busyKey: threadArchiveKey(id.workspace, id.session),
        run: () => handlers.restore(subject),
      });
  } else {
    actions.push(
      {
        id: "pin-thread",
        title: pinned ? "Unpin thread" : "Pin thread",
        icon: <PinIcon filled={pinned} />,
        busyKey: threadPinKey(id.workspace, id.session),
        run: () => handlers.setPinned(subject, !pinned),
      },
      {
        id: "archive-thread",
        title: "Archive thread",
        icon: <ArchiveIcon />,
        hint: archiveThreadShortcut(handlers.platform),
        busyKey: threadArchiveKey(id.workspace, id.session),
        run: () => handlers.archive(subject),
      },
    );
  }
  if (session.hasUnseenUpdate) {
    actions.push({
      id: "mark-read",
      title: "Mark as read",
      icon: <CheckIcon />,
      busyKey: threadReadKey(id.workspace, id.session),
      run: () => handlers.markRead(subject),
    });
  }
  actions.push(
    {
      id: "scheduled-task",
      title: handlers.hasScheduledTask(subject) ? "Edit scheduled task…" : "Add scheduled task…",
      icon: <ClockIcon />,
      run: () => handlers.openScheduledTask(subject),
    },
    {
      id: "copy-session-id",
      title: "Copy session ID",
      icon: <CopyIcon />,
      run: () => handlers.copySessionId(subject),
    },
  );
  return actions;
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
