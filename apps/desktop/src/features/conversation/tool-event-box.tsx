import type { EventView } from "../../../contracts/client-core";
import type { TimelineToolCall } from "../../../contracts/timeline-types";
import { EventBox } from "./event-box";
import { MessageMarkdown } from "./message-markdown";

/** A call that reached out of the thread: its main text, its other inputs and the result. */
export function ToolEventBox({
  item,
  event: { kind, label, preview, failure, text = "", inputs = [], result },
  expanded,
  onToggle,
}: {
  readonly item: TimelineToolCall;
  readonly event: EventView;
  readonly expanded: boolean;
  readonly onToggle: () => void;
}) {
  return (
    <EventBox
      kind={kind}
      label={label}
      preview={preview}
      failure={failure}
      expanded={expanded}
      onToggle={onToggle}
      running={item.status === "running" ? { detail: item.detail } : undefined}
      attributes={{ "data-tool-name": item.toolName }}
    >
      <div className="event-box__body">
        <MessageMarkdown text={text} />
        <dl className="event-box__lines">
          {inputs.map(({ name, value }) => (
            <div className="event-box__line" key={name}>
              <dt>{name}:</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <pre className="event-box__result">{result}</pre>
      </div>
    </EventBox>
  );
}
