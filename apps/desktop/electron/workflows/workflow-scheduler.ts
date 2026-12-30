import {
  blockingDependencies,
  type WorkflowNodeStatus,
  type WorkflowRecord,
} from "../../contracts/workflows";

interface LeadTaskState {
  readonly stage: string;
  readonly outcome?: string;
}

/**
 * A subtask's result: merged once its lead is done without closing it, failed when closed.
 * A saved merged or skipped result never changes; a saved failed one becomes merged when its lead
 * is done without closing.
 */
export function subtaskResult(
  saved: WorkflowNodeStatus,
  lead: LeadTaskState | undefined,
): WorkflowNodeStatus {
  if (saved === "merged" || saved === "skipped") return saved;
  if (lead?.stage === "done") return lead.outcome === "closed" ? "failed" : "merged";
  return saved === "failed" ? "failed" : "running";
}

/**
 * The IDs to start now: unblocked waiting subtasks in ordinal order, up to the free concurrency.
 * A held workflow (archived, or its tree paused) starts none.
 */
export function nextStarts(workflow: WorkflowRecord, held: boolean): string[] {
  if (held) return [];
  const running = workflow.nodes.filter((node) => node.status === "running").length;
  return workflow.nodes
    .filter(
      (node) =>
        node.status === "waiting" && blockingDependencies(node, workflow.nodes).length === 0,
    )
    .sort(
      (a, b) => a.ordinal - b.ordinal || a.taskId.localeCompare(b.taskId, "en", { numeric: true }),
    )
    .slice(0, Math.max(0, workflow.concurrency - running))
    .map((node) => node.taskId);
}
