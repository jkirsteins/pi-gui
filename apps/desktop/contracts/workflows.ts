export const WORKFLOWS_FILE_VERSION = 1;

export type WorkflowEdgeKind = "design" | "order";
export type WorkflowNodeStatus = "waiting" | "running" | "merged" | "failed";

export interface WorkflowEdge {
  readonly taskId: string;
  readonly kind: WorkflowEdgeKind;
}

export interface WorkflowNodeView {
  readonly taskId: string;
  readonly title: string;
  readonly ordinal: number;
  readonly waitsOn: readonly WorkflowEdge[];
  readonly status: WorkflowNodeStatus;
  readonly lead?: { readonly workspaceId: string; readonly sessionId: string };
  readonly error?: string;
}

export interface WorkflowNode extends WorkflowNodeView {
  readonly lead?: {
    readonly workspaceId: string;
    readonly sessionId: string;
    readonly path: string;
  };
  /** Order-only dependencies the lead's build still waits for. */
  readonly buildWaitsOn?: readonly string[];
}

export interface WorkflowRecord {
  readonly id: string;
  /** The workflow thread. */
  readonly workspaceId: string;
  readonly sessionId: string;
  readonly projectWorkspaceId: string;
  readonly parentTask: string;
  readonly parentTitle: string;
  readonly concurrency: number;
  readonly nodes: readonly WorkflowNode[];
}

export interface WorkflowView extends Omit<WorkflowRecord, "nodes" | "projectWorkspaceId"> {
  readonly nodes: readonly WorkflowNodeView[];
}

/** The dependencies that keep a waiting subtask from starting: unmerged design edges and failed edges. */
export function blockingDependencies(
  node: Pick<WorkflowNodeView, "waitsOn">,
  nodes: readonly Pick<WorkflowNodeView, "taskId" | "status">[],
): string[] {
  const status = new Map(nodes.map((entry) => [entry.taskId, entry.status]));
  return node.waitsOn
    .filter((edge) => {
      const state = status.get(edge.taskId);
      return state === "failed" || (edge.kind === "design" && state !== "merged");
    })
    .map((edge) => edge.taskId);
}

/** What the window gets: no worktree paths and no build holds. */
export function workflowView(record: WorkflowRecord): WorkflowView {
  const { projectWorkspaceId: _project, nodes, ...rest } = record;
  return {
    ...rest,
    nodes: nodes.map(({ buildWaitsOn: _waits, lead, ...node }) => ({
      ...node,
      ...(lead ? { lead: { workspaceId: lead.workspaceId, sessionId: lead.sessionId } } : {}),
    })),
  };
}
