import type { DecisionDetails } from "@pi-gui/session-driver";

/** A lead's own decision: who decided, which decision, and what, why, cost and impact. */
export function DecisionEntry({ decision }: { readonly decision: DecisionDetails }) {
  const who =
    decision.decidedBy === "lead" ? "Decided by the lead" : "Decided by the workflow lead";
  return (
    <article
      className="timeline-item timeline-item--decision"
      data-decided-by={decision.decidedBy}
      data-testid="timeline-decision"
    >
      <header className="timeline-item__decision-header">
        <span className="timeline-item__decision-who">{who}</span>
        <span className="timeline-item__decision-label">{decision.label}</span>
        {decision.subtask ? (
          <span className="timeline-item__decision-subtask" data-testid="decision-subtask">
            {decision.subtask.taskId} {decision.subtask.title}
          </span>
        ) : null}
      </header>
      <dl className="timeline-item__decision-lines">
        <dt>What:</dt>
        <dd>{decision.what}</dd>
        <dt>Why:</dt>
        <dd>{decision.why}</dd>
        <dt>Cost:</dt>
        <dd>{decision.cost}</dd>
        <dt>Impact:</dt>
        <dd>{decision.impact}</dd>
      </dl>
    </article>
  );
}
