import type { DecisionDetails } from "@pi-gui/session-driver";
import type { EventView } from "../../../contracts/client-core";
import { EventBox } from "./event-box";

/** A lead's own decision: who decided, which decision, and what, why, cost and impact. */
export function DecisionEntry({
  decision,
  event,
  expanded,
  onToggle,
}: {
  readonly decision: DecisionDetails;
  readonly event: EventView;
  readonly expanded: boolean;
  readonly onToggle: () => void;
}) {
  return (
    <EventBox
      {...event}
      expanded={expanded}
      onToggle={onToggle}
      attributes={{ "data-testid": "timeline-decision", "data-decided-by": decision.decidedBy }}
      extra={
        <>
          <span className="event-box__meta">{decision.label}</span>
          {decision.subtask ? (
            <span className="event-box__meta" data-testid="decision-subtask">
              {decision.subtask.taskId} {decision.subtask.title}
            </span>
          ) : null}
        </>
      }
    >
      <dl className="event-box__body event-box__lines">
        <dt>What:</dt>
        <dd>{decision.what}</dd>
        <dt>Why:</dt>
        <dd>{decision.why}</dd>
        <dt>Cost:</dt>
        <dd>{decision.cost}</dd>
        <dt>Impact:</dt>
        <dd>{decision.impact}</dd>
      </dl>
    </EventBox>
  );
}
