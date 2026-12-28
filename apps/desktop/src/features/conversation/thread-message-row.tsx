import type { ThreadMessageDetails } from "@pi-gui/session-driver";
import { senderThreadId, threadMessageBody } from "../../../contracts/thread-message";
import type { EventView } from "../../../contracts/client-core";
import { EventBox } from "./event-box";
import { MessageMarkdown } from "./message-markdown";

export function ThreadMessageRow({
  details,
  event,
  text,
  expanded,
  onToggle,
  canOpenThread,
  onOpenThread,
}: {
  readonly details: ThreadMessageDetails;
  readonly event: EventView;
  readonly text: string;
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly canOpenThread: boolean;
  readonly onOpenThread?: (threadId: string) => void;
}) {
  const threadId = senderThreadId(details);
  return (
    <EventBox
      {...event}
      expanded={expanded}
      onToggle={onToggle}
      toggleTestId="thread-message-toggle"
      labelTestId="message-project-origin"
      previewTestId="thread-message-preview"
      attributes={{ "data-testid": "thread-message-row" }}
    >
      <div className="event-box__body" data-testid="thread-message-body">
        <div className="thread-message__card-header">
          {canOpenThread && onOpenThread && threadId !== undefined ? (
            <button
              type="button"
              className="thread-message__open"
              data-testid="thread-message-open"
              onClick={() => onOpenThread(threadId)}
            >
              {event.label}
            </button>
          ) : (
            <span>{event.label}</span>
          )}
        </div>
        <div className="message">
          <MessageMarkdown text={threadMessageBody(details, text)} />
        </div>
      </div>
    </EventBox>
  );
}
