import { summarizeThreadMessage, type ThreadMessage } from "../../../contracts/thread-message";
import { ChevronRightIcon } from "../../ui/icons";
import { MessageMarkdown } from "./message-markdown";

export function ThreadMessageRow({
  message,
  expanded,
  onToggle,
  canOpenThread,
  onOpenThread,
}: {
  readonly message: ThreadMessage;
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly canOpenThread: boolean;
  readonly onOpenThread?: (threadId: string) => void;
}) {
  const summary = summarizeThreadMessage(message);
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
            {canOpenThread && onOpenThread ? (
              <button
                type="button"
                className="thread-message__open"
                data-testid="thread-message-open"
                onClick={() => onOpenThread(message.threadId)}
              >
                {summary.sender}
              </button>
            ) : (
              <span>{summary.sender}</span>
            )}
          </div>
          <div className="message">
            <MessageMarkdown text={message.body} />
          </div>
        </div>
      ) : null}
    </article>
  );
}
