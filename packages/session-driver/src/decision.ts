/** The custom message type of a lead's own decision, written by the lifecycle plugin and by pi-gui. */
export const DECISION_CUSTOM_TYPE = "pi-gui.decision";

export interface DecisionDetails {
  /** The decision type id, such as "question" or "design". */
  readonly type: string;
  readonly label: string;
  readonly decidedBy: "lead" | "workflow-lead";
  /** Set in an epic: the subtask whose card was decided. */
  readonly subtask?: { readonly taskId: string; readonly title: string };
  readonly what: string;
  readonly why: string;
  readonly cost: string;
  readonly impact: string;
}

const text = (value: unknown): value is string => typeof value === "string" && value !== "";

/** The details of a decision entry, or undefined when they do not have this shape. */
export function readDecisionDetails(details: unknown): DecisionDetails | undefined {
  if (typeof details !== "object" || details === null) return undefined;
  const record = details as Record<string, unknown>;
  if (record.decidedBy !== "lead" && record.decidedBy !== "workflow-lead") return undefined;
  if (!text(record.type) || !text(record.label) || !text(record.what)) return undefined;
  if (!text(record.why) || !text(record.cost) || !text(record.impact)) return undefined;
  const subtask = record.subtask as Record<string, unknown> | undefined;
  return {
    type: record.type,
    label: record.label,
    decidedBy: record.decidedBy,
    ...(subtask && text(subtask.taskId) && text(subtask.title)
      ? { subtask: { taskId: subtask.taskId, title: subtask.title } }
      : {}),
    what: record.what,
    why: record.why,
    cost: record.cost,
    impact: record.impact,
  };
}
