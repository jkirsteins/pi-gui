import { DESIGN_APPROVAL_TITLE_PREFIX } from "../../../plugins/lifecycle/src/approval-title";
import type { SessionExtensionDialogRecord, TaskProgressView } from "./desktop-state";
import type { LeadDecisionSettings } from "./lead-decisions";
import { PROGRESS_STATUS_CLASS } from "./task-progress";
import { leadCardsForUser } from "./workflow-cards";
import { directBlockers, milestoneName, sharedBlockers, workflowSteps } from "./workflow-order";
import {
  workflowCounts,
  workflowNodeKind,
  type UiBySession,
  type WorkflowCounts,
  type WorkflowNodeKind,
} from "./workflow-progress";
import { blockingDependencies, type WorkflowNodeView, type WorkflowView } from "./workflows";

interface LeadRef {
  readonly workspaceId: string;
  readonly sessionId: string;
}

export interface DesignApproval {
  readonly lead: LeadRef;
  readonly requestId: string;
  readonly title: string;
  readonly message: string;
}

export interface NodeState {
  readonly kind: WorkflowNodeKind;
  readonly label: string;
  readonly detail?: string;
  readonly loop?: string;
}

export function nodeState(
  node: WorkflowNodeView,
  workflow: WorkflowView,
  ui: UiBySession,
  leadDecisions: LeadDecisionSettings | undefined,
  hidden: readonly string[],
  progress?: TaskProgressView,
): NodeState {
  const kind = workflowNodeKind(node, workflow, ui, leadDecisions);
  if (kind === "done") return { kind, label: "Done" };
  if (kind === "skipped") return { kind, label: "Skipped" };
  if (kind === "failed") return { kind, label: "Failed" };
  if (kind === "needs-you")
    return { kind, label: "Needs you", ...(progress?.loop ? { loop: progress.loop } : {}) };
  if (kind === "running")
    return progress
      ? {
          kind,
          label: progress.stageShort,
          detail: progress.line,
          ...(progress.loop ? { loop: progress.loop } : {}),
        }
      : { kind, label: "Running" };
  if (kind === "queued") return { kind, label: "Ready - queued" };
  const ended = blockingDependencies(node, workflow.nodes).filter(
    (id) => workflow.nodes.find((entry) => entry.taskId === id)?.status === "failed",
  );
  if (ended.length > 0)
    return { kind: "waiting", label: `Blocked: ${ended.join(", ")} ended without a merge` };
  const blockers = directBlockers(node, workflow.nodes).filter((id) => !hidden.includes(id));
  return {
    kind: "waiting",
    label: blockers.length > 0 ? `Waiting on ${blockers.join(", ")}` : "Waiting",
  };
}

/** Every open "Approve design" confirm card of the workflow's running leads that waits for the user. */
export function designApprovals(
  workflow: WorkflowView,
  ui: UiBySession,
  leadDecisions: LeadDecisionSettings | undefined,
): DesignApproval[] {
  return workflow.nodes.flatMap((node) =>
    node.status !== "running" || !node.lead
      ? []
      : leadCardsForUser(
          { workflows: [workflow], sessionExtensionUiBySession: ui, leadDecisions },
          node.lead,
        )
          .filter(
            (dialog): dialog is Extract<SessionExtensionDialogRecord, { kind: "confirm" }> =>
              dialog.kind === "confirm" && dialog.title.startsWith(DESIGN_APPROVAL_TITLE_PREFIX),
          )
          .map((dialog) => ({
            lead: node.lead!,
            requestId: dialog.requestId,
            title: dialog.title,
            message: dialog.message,
          })),
  );
}

export interface BoardModelRow {
  readonly node: WorkflowNodeView;
  readonly state: NodeState;
  readonly loops: readonly string[];
  readonly statusClass: string;
}
export interface BoardModelStep {
  readonly number: number;
  readonly name: string;
  readonly shared: readonly string[];
  readonly done: number;
  readonly complete: boolean;
  readonly hasFold: boolean;
  readonly rows: readonly BoardModelRow[];
}
export interface BoardModelAttention {
  readonly node: WorkflowNodeView;
  readonly kind: "failed" | "needs-you";
}
export interface WorkflowBoardModel {
  readonly title: string;
  readonly counts: WorkflowCounts;
  readonly slots: number;
  readonly concurrency: number;
  readonly attention: readonly BoardModelAttention[];
  readonly steps: readonly BoardModelStep[];
  readonly approvals: readonly DesignApproval[];
}

export function workflowBoard(
  workflow: WorkflowView,
  ui: UiBySession,
  leadDecisions: LeadDecisionSettings | undefined,
  progressByLead: Readonly<Record<string, TaskProgressView>> = {},
): WorkflowBoardModel {
  const { nodes } = workflow;
  const kindOf = (node: WorkflowNodeView) => workflowNodeKind(node, workflow, ui, leadDecisions);
  const attention = (["failed", "needs-you"] as const).flatMap((kind) =>
    [...nodes]
      .filter((node) => kindOf(node) === kind)
      .sort((a, b) => a.ordinal - b.ordinal)
      .map((node) => ({ node, kind })),
  );
  const steps = workflowSteps(nodes).map((step, index): BoardModelStep => {
    const shared = sharedBlockers(step, nodes);
    const done = step.filter((node) => node.status === "merged").length;
    return {
      number: index + 1,
      name: milestoneName(workflow.milestones, index),
      shared,
      done,
      complete: step.every((node) => node.status === "merged" || node.status === "skipped"),
      hasFold: done > 0 && done < step.length,
      rows: step.map((node) => {
        const state = nodeState(
          node,
          workflow,
          ui,
          leadDecisions,
          shared,
          node.lead ? progressByLead[`${node.lead.workspaceId}:${node.lead.sessionId}`] : undefined,
        );
        return {
          node,
          state,
          loops: state.loop ? [state.loop] : [],
          statusClass: state.detail ? PROGRESS_STATUS_CLASS : "workflow-board__status",
        };
      }),
    };
  });
  return {
    title: `Workflow: ${workflow.parentTask}`,
    counts: workflowCounts(workflow, ui, leadDecisions),
    slots: nodes.filter((node) => node.status === "running").length,
    concurrency: workflow.concurrency,
    attention,
    steps,
    approvals: designApprovals(workflow, ui, leadDecisions),
  };
}
