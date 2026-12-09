export const WORKFLOWS_FILE_VERSION = 1;

export type WorkflowNodeStatus = "waiting" | "running" | "merged" | "failed";

export interface WorkflowNodeView {
  readonly taskId: string;
  readonly title: string;
  readonly ordinal: number;
  /** IDs of the subtasks that must be merged before this one starts. */
  readonly waitsOn: readonly string[];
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

/** The dependencies that keep a waiting subtask from starting: every one that is not merged. */
export function blockingDependencies(
  node: Pick<WorkflowNodeView, "waitsOn">,
  nodes: readonly Pick<WorkflowNodeView, "taskId" | "status">[],
): string[] {
  const status = new Map(nodes.map((entry) => [entry.taskId, entry.status]));
  return node.waitsOn.filter((id) => status.get(id) !== "merged");
}

/** What the window gets: no worktree paths. */
export function workflowView(record: WorkflowRecord): WorkflowView {
  const { projectWorkspaceId: _project, nodes, ...rest } = record;
  return {
    ...rest,
    nodes: nodes.map(({ lead, ...node }) => ({
      ...node,
      ...(lead ? { lead: { workspaceId: lead.workspaceId, sessionId: lead.sessionId } } : {}),
    })),
  };
}
