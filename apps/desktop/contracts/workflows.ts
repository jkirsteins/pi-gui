import type { DecisionEntryMessage } from "./lead-decisions";
import { planOf, subtaskText } from "./thread-list-facts";

export const WORKFLOWS_FILE_VERSION = 1;

export type WorkflowNodeStatus = "waiting" | "running" | "merged" | "failed" | "skipped";

export interface WorkflowNodeView {
  readonly taskId: string;
  readonly title: string;
  readonly ordinal: number;
  /** IDs of the subtasks that must be merged or skipped before this one starts. */
  readonly waitsOn: readonly string[];
  readonly status: WorkflowNodeStatus;
  readonly lead?: { readonly workspaceId: string; readonly sessionId: string };
  readonly error?: string;
  /** pi-gui archived this lead and its workers once; never again. */
  readonly leadArchived?: true;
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
  /** Index i names step i + 1; absent in workflows stored before milestones. */
  readonly milestones?: readonly string[];
  readonly nodes: readonly WorkflowNode[];
  /** Decision entries saved with their plan that the thread's session does not have yet. */
  readonly unpostedDecisions?: readonly UnpostedDecision[];
  /** The workflow thread was told that no subtask is left to run, for the plan as it is. */
  readonly toldNothingLeft?: boolean;
}

export interface UnpostedDecision {
  readonly id: string;
  readonly entry: DecisionEntryMessage;
}

export interface WorkflowView extends Omit<
  WorkflowRecord,
  "nodes" | "unpostedDecisions" | "toldNothingLeft"
> {
  readonly nodes: readonly WorkflowNodeView[];
}

/** The dependencies that keep a waiting subtask from starting: every one that is neither merged nor skipped. */
export function blockingDependencies(
  node: Pick<WorkflowNodeView, "waitsOn">,
  nodes: readonly Pick<WorkflowNodeView, "taskId" | "status">[],
): string[] {
  const places = planOf(nodes).blocking(subtaskText(node));
  return Array.from(places, (place) => node.waitsOn[place]!);
}

/** What the window gets: no worktree paths. */
export function workflowView(record: WorkflowRecord): WorkflowView {
  const { nodes, unpostedDecisions: _unposted, toldNothingLeft: _told, ...rest } = record;
  return {
    ...rest,
    nodes: nodes.map(({ lead, ...node }) => ({
      ...node,
      ...(lead ? { lead: { workspaceId: lead.workspaceId, sessionId: lead.sessionId } } : {}),
    })),
  };
}

export interface PlanEdge {
  readonly task: string;
  readonly waitsOn: string;
}

export function hasCycle(ids: readonly string[], edges: readonly PlanEdge[]): boolean {
  const state = new Map<string, "open" | "done">();
  const visit = (id: string): boolean => {
    if (state.get(id) === "done") return false;
    if (state.get(id) === "open") return true;
    state.set(id, "open");
    const cyclic = edges.filter((edge) => edge.task === id).some((edge) => visit(edge.waitsOn));
    state.set(id, "done");
    return cyclic;
  };
  return ids.some(visit);
}

export type AddedNode = Pick<WorkflowNodeView, "taskId" | "title" | "ordinal" | "status">;

export interface PlanChange {
  /** Failed subtasks to count as done. */
  readonly satisfied: readonly string[];
  /** Waiting subtasks to remove. */
  readonly drop: readonly string[];
  /** Waiting or failed subtasks to leave out of this run. */
  readonly skip?: readonly string[];
  /** Subtasks of the parent to add; each starts with no dependencies before the edges apply. */
  readonly add?: readonly AddedNode[];
  /** The full new edges of the subtasks that have not started; undefined keeps the current ones. */
  readonly edges?: readonly PlanEdge[];
  /** The cleaned milestone names the call gave, one per step. */
  readonly milestones?: readonly string[];
  /** `planShape` of the plan the card showed; saving refuses when the plan to save differs. */
  readonly shown: string;
  /** Each subtask's status as the card showed it. */
  readonly seen: Readonly<Record<string, WorkflowNodeStatus>>;
  /** Set when the thread decided the change itself: the entry to show once it is saved. */
  readonly decision?: DecisionEntryMessage;
}

export type PlanChangeResult =
  { readonly saved: true } | { readonly saved: false; readonly reason: string };

/** The nodes after the change, or why the change is refused. */
export function changePlan<N extends WorkflowNodeView>(
  nodes: readonly N[],
  change: Omit<PlanChange, "shown">,
): N[] | string {
  const added = change.add ?? [];
  const addedIds = new Set(added.map((entry) => entry.taskId));
  for (const [index, entry] of added.entries())
    if (
      nodes.some((node) => node.taskId === entry.taskId) ||
      added.slice(0, index).some((other) => other.taskId === entry.taskId)
    )
      return `${entry.taskId} is already in the workflow.`;
  const all = [...nodes, ...added.map((entry) => ({ ...entry, waitsOn: [] }) as unknown as N)];
  const byId = new Map(all.map((node) => [node.taskId, node]));
  const edges = change.edges ?? [];
  const skip = change.skip ?? [];
  for (const id of [
    ...skip,
    ...change.satisfied,
    ...change.drop,
    ...edges.flatMap((edge) => [edge.task, edge.waitsOn]),
  ])
    if (!byId.has(id)) return `${id} is not a subtask of this workflow.`;
  for (const id of change.satisfied)
    if (change.drop.includes(id)) return `${id} is named in both satisfied and drop.`;
  for (const id of skip) {
    if (change.satisfied.includes(id)) return `${id} is named in both skip and satisfied.`;
    if (change.drop.includes(id)) return `${id} is named in both skip and drop.`;
    const status = byId.get(id)!.status;
    if (status !== "waiting" && status !== "failed")
      return `${id} is ${status}; only a waiting or failed subtask can be skipped.`;
  }
  for (const id of change.satisfied) {
    const status = byId.get(id)!.status;
    if (status !== "failed")
      return `${id} is ${status}; only a failed subtask can be counted as done.`;
  }
  for (const id of change.drop) {
    const status = byId.get(id)!.status;
    if (status !== "waiting") return `${id} is ${status}; only a waiting subtask can be dropped.`;
  }
  for (const edge of edges)
    if (change.drop.includes(edge.task) || change.drop.includes(edge.waitsOn))
      return `The edge ${edge.task} waits on ${edge.waitsOn} names a dropped subtask.`;
  for (const edge of edges) {
    if (skip.includes(edge.task) || byId.get(edge.task)!.status === "skipped")
      return `${edge.task} is skipped, so it cannot wait on another subtask.`;
    if (!addedIds.has(edge.task) && byId.get(edge.task)!.status !== "waiting")
      return `${edge.task} has already started, so it cannot wait on another subtask.`;
  }

  const result = all
    .filter((node) => !change.drop.includes(node.taskId))
    .map((node) => {
      let next: N = node;
      if (change.satisfied.includes(node.taskId)) {
        const { error: _error, ...rest } = node;
        next = { ...rest, status: "merged" } as N;
      } else if (skip.includes(node.taskId)) {
        const { error: _error, ...rest } = node;
        next = { ...rest, status: "skipped" } as N;
      }
      const waitsOn =
        change.edges && (next.status === "waiting" || addedIds.has(node.taskId))
          ? edges.filter((edge) => edge.task === node.taskId).map((edge) => edge.waitsOn)
          : next.waitsOn;
      return { ...next, waitsOn: waitsOn.filter((id) => !change.drop.includes(id)) } as N;
    });
  const cyclic = hasCycle(
    result.map((node) => node.taskId),
    result.flatMap((node) => node.waitsOn.map((waitsOn) => ({ task: node.taskId, waitsOn }))),
  );
  return cyclic ? "The edges form a cycle, so nothing could start." : result;
}
