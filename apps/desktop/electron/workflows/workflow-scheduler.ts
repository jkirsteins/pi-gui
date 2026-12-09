import {
  blockingDependencies,
  type WorkflowNodeStatus,
  type WorkflowRecord,
} from "../../contracts/workflows";

interface LeadTaskState {
  readonly stage: string;
  readonly outcome?: string;
}

/** A subtask's result: merged or failed once its lead is done, and a saved result never changes. */
export function subtaskResult(
  saved: WorkflowNodeStatus,
  lead: LeadTaskState | undefined,
): WorkflowNodeStatus {
  if (saved === "merged" || saved === "failed") return saved;
  if (lead?.stage !== "done") return "running";
  return lead.outcome ? "failed" : "merged";
}

/** The IDs to start now: unblocked waiting subtasks in ordinal order, up to the free concurrency. */
export function nextStarts(workflow: WorkflowRecord, archived: boolean): string[] {
  if (archived) return [];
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
