import type { ThreadMessageDetails } from "@pi-gui/session-driver";
import {
  senderThreadId,
  summarizeThreadMessage,
  threadMessageBody,
} from "../../../contracts/thread-message";
import { ChevronRightIcon } from "../../ui/icons";
import { MessageMarkdown } from "./message-markdown";

export function ThreadMessageRow({
  details,
  text,
  expanded,
  onToggle,
  canOpenThread,
  onOpenThread,
}: {
  readonly details: ThreadMessageDetails;
  readonly text: string;
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly canOpenThread: boolean;
  readonly onOpenThread?: (threadId: string) => void;
}) {
  const summary = summarizeThreadMessage(details, text);
  const threadId = senderThreadId(details);
  return (
    <article
      className="timeline-item timeline-item--thread-message"
      data-testid="thread-message-row"
    >
      <button
        type="button"
        className="thread-message__toggle"
        data-testid="thread-message-toggle"
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <span
          className={`timeline-tool__chevron ${expanded ? "timeline-tool__chevron--expanded" : ""}`}
        >
          <ChevronRightIcon />
        </span>
        <span className="thread-message__sender" data-testid="message-project-origin">
          {summary.sender}
        </span>
        <span className="thread-message__preview" data-testid="thread-message-preview">
          {summary.preview}
        </span>
      </button>
      {expanded ? (
        <div className="thread-message__card" data-testid="thread-message-body">
          <div className="thread-message__card-header">
            {canOpenThread && onOpenThread && threadId !== undefined ? (
              <button
                type="button"
                className="thread-message__open"
                data-testid="thread-message-open"
                onClick={() => onOpenThread(threadId)}
              >
                {summary.sender}
              </button>
            ) : (
              <span>{summary.sender}</span>
            )}
          </div>
          <div className="message">
            <MessageMarkdown text={threadMessageBody(details, text)} />
          </div>
        </div>
      ) : null}
    </article>
  );
}
