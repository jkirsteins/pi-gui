import type { WorkspaceSessionTarget } from "../../../contracts/desktop-state";
import { queuedEditCancelKey } from "../../app/actions/action-keys";
import { ActionErrorAlert, ActionPendingIndicator } from "../../app/actions/action-feedback";
import { useActionStatuses, usePendingKeys } from "../../app/actions/use-desktop-actions";

interface QueuedEditBarProps {
  readonly editingQueuedMessageId?: string;
  readonly onCancelEdit: () => void;
  /** The thread whose Cancel progress and error show on the bar; absent shows none. */
  readonly actionTarget?: WorkspaceSessionTarget;
}

/** Above the message box while it holds a queued message; the queue itself is in the transcript. */
export function QueuedEditBar({
  editingQueuedMessageId,
  onCancelEdit,
  actionTarget,
}: QueuedEditBarProps) {
  const cancelKeys = actionTarget
    ? [queuedEditCancelKey(actionTarget.workspaceId, actionTarget.sessionId)]
    : [];
  const cancelStatuses = useActionStatuses(cancelKeys);
  const cancelPending = usePendingKeys(cancelKeys).size > 0;
  if (!editingQueuedMessageId) {
    return null;
  }

  return (
    <div className="queued-composer-edit">
      <div
        className="queued-composer-messages__editing"
        data-testid="queued-composer-editing"
        aria-busy={cancelPending || undefined}
      >
        <span>Editing queued message</span>
        <ActionPendingIndicator statuses={cancelStatuses} />
        <button type="button" disabled={cancelPending} onClick={onCancelEdit}>
          Cancel
        </button>
      </div>
      <ActionErrorAlert statuses={cancelStatuses} />
    </div>
  );
}
