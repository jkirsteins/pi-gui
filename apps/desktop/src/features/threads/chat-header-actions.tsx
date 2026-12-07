import type { SessionRecord } from "../../../contracts/desktop-state";
import { ThreadActionsMenu } from "./thread-actions";
import type { ThreadAction } from "./thread-actions";
import type { ThreadMenuState } from "./hooks/use-thread-actions";
import { formatRelativeTime } from "../../lib/string-utils";
import {
  ActionErrorAlert,
  ActionPendingIndicator,
  isActionBusy,
} from "../../app/actions/action-feedback";
import { SIDEBAR_COLLAPSED_KEY, threadActionKeys } from "../../app/actions/action-keys";
import { useActionStatuses } from "../../app/actions/use-desktop-actions";

interface ChatHeaderActionsProps {
  readonly workspaceId: string;
  readonly session: SessionRecord;
  readonly runningLabel: string;
  readonly threadMenu: ThreadMenuState;
  readonly actions: readonly ThreadAction[] | undefined;
}

/**
 * The status text and actions button the topbar shows for an open thread. The
 * menu list itself comes from the shared thread actions, so every surface
 * offers the same set.
 */
export function ChatHeaderActions({
  workspaceId,
  session,
  runningLabel,
  threadMenu,
  actions,
}: ChatHeaderActionsProps) {
  const actionStatuses = useActionStatuses(threadActionKeys(workspaceId, session.id));
  return (
    <>
      <div className="chat-header__status">
        {session.status === "running" ? runningLabel : formatRelativeTime(session.updatedAt)}
      </div>
      <div
        className="chat-header__menu-wrap"
        ref={threadMenu.openMenu?.surface === "header" ? threadMenu.menuWrapRef : undefined}
      >
        <button
          aria-haspopup="menu"
          aria-expanded={threadMenu.openMenu?.surface === "header"}
          aria-label="Thread actions"
          aria-busy={isActionBusy(actionStatuses) ? true : undefined}
          className="icon-button"
          data-testid="thread-header-menu"
          type="button"
          onClick={threadMenu.toggleHeaderMenu}
        >
          …
        </button>
        <ActionPendingIndicator statuses={actionStatuses} />
        {threadMenu.openMenu?.surface === "header" && actions ? (
          <ThreadActionsMenu actions={actions} className="chat-header__menu" />
        ) : null}
      </div>
    </>
  );
}

/** The open thread's action failure, shown under the header so it is visible with the sidebar hidden. */
export function ChatHeaderActionError({
  workspaceId,
  sessionId,
}: {
  readonly workspaceId: string;
  readonly sessionId: string;
}) {
  const statuses = useActionStatuses([
    ...threadActionKeys(workspaceId, sessionId),
    SIDEBAR_COLLAPSED_KEY,
  ]);
  return (
    <div className="action-error-stack--header" data-testid="header-action-errors">
      <ActionErrorAlert className="action-error--header" statuses={statuses} />
    </div>
  );
}
