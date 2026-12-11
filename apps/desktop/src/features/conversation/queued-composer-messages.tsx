import { parseShellCommand } from "@pi-gui/session-driver";
import type {
  ComposerAttachment,
  QueuedComposerMessage,
  WorkspaceSessionTarget,
} from "../../../contracts/desktop-state";
import {
  queuedEditCancelKey,
  queuedMessageActionKeys,
  queuedMessageDeleteKey,
  queuedMessageEditKey,
  queuedMessageSteerKey,
} from "../../app/actions/action-keys";
import { ActionErrorAlert, ActionPendingIndicator } from "../../app/actions/action-feedback";
import { useActionStatuses, usePendingKeys } from "../../app/actions/use-desktop-actions";
import { FileIcon } from "../../ui/icons";
import { ImageAttachmentThumb } from "./image-attachment-thumb";
import { parseAnnotatedPrompt } from "./annotations/annotation-prompt";
import { summarizeThreadMessage } from "../../../contracts/thread-message";

function queuedPreview(message: QueuedComposerMessage): string {
  const { text } = message;
  if (message.threadMessage) {
    const summary = summarizeThreadMessage(message.threadMessage, text);
    return `${summary.sender} · ${summary.preview}`;
  }
  const annotated = parseAnnotatedPrompt(text);
  if (!annotated) return text;
  const count = annotated.annotations.length;
  const label = `${count} annotation${count === 1 ? "" : "s"}`;
  return annotated.body.trim() ? `${annotated.body.trim()} · ${label}` : label;
}

interface QueuedComposerMessagesProps {
  readonly messages: readonly QueuedComposerMessage[];
  readonly editingQueuedMessageId?: string;
  readonly onEditMessage: (messageId: string) => void;
  readonly onRemoveMessage: (messageId: string) => void;
  readonly onSteerMessage: (messageId: string) => void;
  readonly onCancelEdit: () => void;
  /** The thread whose action progress and errors show on the rows; absent shows none. */
  readonly actionTarget?: WorkspaceSessionTarget;
}

export function QueuedComposerMessages({
  messages,
  editingQueuedMessageId,
  onEditMessage,
  onRemoveMessage,
  onSteerMessage,
  onCancelEdit,
  actionTarget,
}: QueuedComposerMessagesProps) {
  const cancelKeys = actionTarget
    ? [queuedEditCancelKey(actionTarget.workspaceId, actionTarget.sessionId)]
    : [];
  const cancelStatuses = useActionStatuses(cancelKeys);
  const cancelPending = usePendingKeys(cancelKeys).size > 0;
  if (messages.length === 0 && !editingQueuedMessageId) {
    return null;
  }

  return (
    <div className="queued-composer-messages" data-testid="queued-composer-messages">
      {editingQueuedMessageId ? (
        <>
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
        </>
      ) : null}
      {messages.map((message) => (
        <QueuedMessageRow
          key={message.id}
          message={message}
          editing={message.id === editingQueuedMessageId}
          actionTarget={actionTarget}
          onEditMessage={onEditMessage}
          onRemoveMessage={onRemoveMessage}
          onSteerMessage={onSteerMessage}
        />
      ))}
    </div>
  );
}

function QueuedMessageRow({
  message,
  editing,
  actionTarget,
  onEditMessage,
  onRemoveMessage,
  onSteerMessage,
}: {
  readonly message: QueuedComposerMessage;
  readonly editing: boolean;
  readonly actionTarget?: WorkspaceSessionTarget;
  readonly onEditMessage: (messageId: string) => void;
  readonly onRemoveMessage: (messageId: string) => void;
  readonly onSteerMessage: (messageId: string) => void;
}) {
  const keys = actionTarget
    ? queuedMessageActionKeys(actionTarget.workspaceId, actionTarget.sessionId, message.id)
    : [];
  const statuses = useActionStatuses(keys);
  const pendingKeys = usePendingKeys(keys);
  const pending = (key: (w: string, s: string, m: string) => string) =>
    actionTarget !== undefined &&
    pendingKeys.has(key(actionTarget.workspaceId, actionTarget.sessionId, message.id));

  return (
    <>
      <div
        className={`queued-composer-message ${editing ? "queued-composer-message--editing" : ""} ${message.threadMessage ? "queued-composer-message--thread" : ""}`}
        data-testid="queued-composer-message"
        aria-busy={pendingKeys.size > 0 || undefined}
      >
        <div className="queued-composer-message__header">
          {message.text ? (
            <div className="queued-composer-message__text">{queuedPreview(message)}</div>
          ) : null}
          <div className="queued-composer-message__actions">
            <ActionPendingIndicator statuses={statuses} />
            {/* A shell command runs after the turn; it cannot steer it. */}
            {message.mode !== "steer" && !parseShellCommand(message.text) ? (
              <button
                type="button"
                disabled={pending(queuedMessageSteerKey)}
                onClick={() => onSteerMessage(message.id)}
              >
                Steer
              </button>
            ) : null}
            {/* Annotations cannot be reattached, and an origin header must stay intact. */}
            {parseAnnotatedPrompt(message.text) || message.threadMessage ? null : (
              <button
                type="button"
                disabled={pending(queuedMessageEditKey)}
                onClick={() => onEditMessage(message.id)}
              >
                Edit
              </button>
            )}
            <button
              aria-label={`Delete queued message ${message.text || message.id}`}
              type="button"
              disabled={pending(queuedMessageDeleteKey)}
              onClick={() => onRemoveMessage(message.id)}
            >
              Delete
            </button>
          </div>
        </div>
        {message.attachments.length > 0 ? (
          <div className="queued-composer-message__attachments">
            {message.attachments.map((attachment, index) => (
              <QueuedAttachmentPreview
                attachment={attachment}
                key={`${message.id}:${attachment.name}:${index}`}
              />
            ))}
          </div>
        ) : null}
      </div>
      <ActionErrorAlert statuses={statuses} />
    </>
  );
}

function QueuedAttachmentPreview({ attachment }: { readonly attachment: ComposerAttachment }) {
  return (
    <div className={`queued-composer-attachment queued-composer-attachment--${attachment.kind}`}>
      {attachment.kind === "image" ? (
        <ImageAttachmentThumb
          className="queued-composer-attachment__preview"
          name={attachment.name}
          src={`data:${attachment.mimeType};base64,${attachment.data}`}
        />
      ) : (
        <>
          <span className="queued-composer-attachment__icon" aria-hidden="true">
            <FileIcon />
          </span>
          <span className="queued-composer-attachment__name">{attachment.name}</span>
        </>
      )}
    </div>
  );
}
