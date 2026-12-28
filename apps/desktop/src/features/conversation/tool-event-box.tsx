import type { TimelineToolCall } from "../../../contracts/timeline-types";
import { EventBox } from "./event-box";
import { MessageMarkdown } from "./message-markdown";
import { toolResultText, type ToolEvent } from "./timeline-events";

/** A call that reached out of the thread: its main text, its other inputs and the result. */
export function ToolEventBox({
  item,
  event: { textKey, ...event },
  expanded,
  onToggle,
}: {
  readonly item: TimelineToolCall;
  readonly event: ToolEvent;
  readonly expanded: boolean;
  readonly onToggle: () => void;
}) {
  const input = Object.entries(
    typeof item.input === "object" && item.input !== null ? item.input : {},
  );
  const text = input.find(([key]) => key === textKey)?.[1];
  const others = input.filter(([key]) => key !== textKey);
  const result = toolResultText(item.output);
  return (
    <EventBox
      {...event}
      expanded={expanded}
      onToggle={onToggle}
      running={item.status === "running" ? { detail: item.detail } : undefined}
      attributes={{ "data-tool-name": item.toolName }}
    >
      <div className="event-box__body">
        <MessageMarkdown text={typeof text === "string" ? text : event.preview} />
        {others.length > 0 ? (
          <dl className="event-box__lines">
            {others.map(([key, value]) => (
              <div className="event-box__line" key={key}>
                <dt>{key}:</dt>
                <dd>{typeof value === "string" ? value : JSON.stringify(value)}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {result ? <pre className="event-box__result">{result}</pre> : null}
      </div>
    </EventBox>
  );
}
