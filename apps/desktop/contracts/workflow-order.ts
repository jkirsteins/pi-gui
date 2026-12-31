import {
  checkMilestones as coreCheckMilestones,
  compareWorkflowNodes as coreCompareWorkflowNodes,
  milestoneName as coreMilestoneName,
  nextMilestones as coreNextMilestones,
} from "./client-core";
import { compareTaskIds, nodeFacts, planOf, subtaskText } from "./thread-list-facts";
import type { WorkflowNodeView } from "./workflows";

type Nodes = readonly WorkflowNodeView[];

export const compareWorkflowNodes = (a: WorkflowNodeView, b: WorkflowNodeView) =>
  coreCompareWorkflowNodes(a.ordinal, b.ordinal, Math.sign(compareTaskIds(a.taskId, b.taskId)));

/** Step `i + 1` is index `i`: depth 0 waits on nothing, else 1 + the deepest dependency. */
export function workflowSteps(nodes: Nodes): WorkflowNodeView[][] {
  const steps = JSON.parse(planOf(nodes).steps()) as number[][];
  return steps.map((step) => step.map((place) => nodes[place]!));
}

/** Unmerged dependencies, minus those another unmerged dependency already waits on. */
export function directBlockers(node: WorkflowNodeView, nodes: Nodes): string[] {
  return JSON.parse(planOf(nodes).directBlockers(subtaskText(node))) as string[];
}

/** The scheduler's own start condition: waiting with every dependency merged. */
export function isQueued(node: WorkflowNodeView, nodes: Nodes): boolean {
  return planOf(nodes).isQueued(subtaskText(node));
}

/** Direct blockers that every blocked row of the step has, when two or more rows are blocked. */
export function sharedBlockers(step: Nodes, nodes: Nodes): string[] {
  return JSON.parse(planOf(nodes).sharedBlockers(JSON.stringify(nodeFacts(step)))) as string[];
}

export function relatedTasks(
  taskId: string,
  nodes: Nodes,
): { upstream: ReadonlySet<string>; downstream: ReadonlySet<string> } {
  const related = JSON.parse(planOf(nodes).relatedTasks(taskId)) as {
    upstream: string[];
    downstream: string[];
  };
  return { upstream: new Set(related.upstream), downstream: new Set(related.downstream) };
}

export function milestoneName(milestones: readonly string[] | undefined, index: number): string {
  return coreMilestoneName(JSON.stringify(milestones ?? null), index);
}

export const stepIds = (nodes: Nodes): string[][] =>
  workflowSteps(nodes).map((step) => step.map((node) => node.taskId));

/** Everything a plan card shows that a change can alter: steps, statuses, dependencies and names. */
export function planShape(nodes: Nodes, milestones: readonly string[] | undefined): string {
  return JSON.stringify({
    steps: stepIds(nodes),
    nodes: nodes.map((node) => [node.taskId, node.status, node.waitsOn]),
    milestones: milestones ?? null,
  });
}

const givenNames = (value: unknown) => ({
  names: Array.isArray(value)
    ? value.map((name) => (typeof name === "string" ? name : null))
    : undefined,
});

interface Named {
  readonly error?: string;
  readonly names?: readonly string[];
}

/** The cleaned names, or why they are refused. */
export function checkMilestones(nodes: Nodes, value: unknown): readonly string[] | string {
  const { error, names } = JSON.parse(
    coreCheckMilestones(JSON.stringify({ after: nodeFacts(nodes), given: givenNames(value) })),
  ) as Named;
  return error ?? names ?? [];
}

/** The names a change would save, or why it is refused. */
export function nextMilestones(
  before: Nodes,
  after: Nodes,
  stored: readonly string[] | undefined,
  given: unknown,
): { readonly milestones?: readonly string[] } | string {
  const { error, names } = JSON.parse(
    coreNextMilestones(
      JSON.stringify({
        before: nodeFacts(before, after),
        after: nodeFacts(after, before),
        stored,
        given: given === undefined ? undefined : givenNames(given),
      }),
    ),
  ) as Named;
  return error ?? (names ? { milestones: names } : {});
}
