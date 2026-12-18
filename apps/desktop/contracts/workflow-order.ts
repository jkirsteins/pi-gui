import { blockingDependencies, type WorkflowNodeView } from "./workflows";

type Nodes = readonly WorkflowNodeView[];

export const compareWorkflowNodes = (a: WorkflowNodeView, b: WorkflowNodeView) =>
  a.ordinal - b.ordinal || a.taskId.localeCompare(b.taskId, "en", { numeric: true });

/** Step `i + 1` is index `i`: depth 0 waits on nothing, else 1 + the deepest dependency. */
export function workflowSteps(nodes: Nodes): WorkflowNodeView[][] {
  const byId = new Map(nodes.map((node) => [node.taskId, node]));
  const depths = new Map<string, number>();
  const visiting = new Set<string>();
  const depthOf = (node: WorkflowNodeView): number => {
    const known = depths.get(node.taskId);
    if (known !== undefined) return known;
    visiting.add(node.taskId);
    const dependencyDepths = node.waitsOn.flatMap((id) => {
      const dependency = byId.get(id);
      return dependency && !visiting.has(id) ? [depthOf(dependency)] : [];
    });
    visiting.delete(node.taskId);
    const depth = dependencyDepths.length === 0 ? 0 : 1 + Math.max(...dependencyDepths);
    depths.set(node.taskId, depth);
    return depth;
  };
  const steps: WorkflowNodeView[][] = [];
  for (const node of [...nodes].sort(compareWorkflowNodes))
    (steps[depthOf(node)] ??= []).push(node);
  return steps;
}

function transitiveDependencies(taskId: string, nodes: Nodes): Set<string> {
  const byId = new Map(nodes.map((node) => [node.taskId, node]));
  const seen = new Set<string>();
  const visit = (id: string) => {
    for (const dependency of byId.get(id)?.waitsOn ?? []) {
      if (seen.has(dependency)) continue;
      seen.add(dependency);
      visit(dependency);
    }
  };
  visit(taskId);
  return seen;
}

/** Unmerged dependencies, minus those another unmerged dependency already waits on. */
export function directBlockers(node: WorkflowNodeView, nodes: Nodes): string[] {
  const blockers = blockingDependencies(node, nodes);
  return blockers.filter(
    (id) => !blockers.some((other) => other !== id && transitiveDependencies(other, nodes).has(id)),
  );
}

/** The scheduler's own start condition: waiting with every dependency merged. */
export function isQueued(node: WorkflowNodeView, nodes: Nodes): boolean {
  return node.status === "waiting" && blockingDependencies(node, nodes).length === 0;
}

/** Direct blockers that every blocked row of the step has, when two or more rows are blocked. */
export function sharedBlockers(step: Nodes, nodes: Nodes): string[] {
  const blocked = step
    .filter((node) => node.status === "waiting")
    .map((node) => directBlockers(node, nodes))
    .filter((blockers) => blockers.length > 0);
  if (blocked.length < 2) return [];
  return blocked[0]!.filter((id) => blocked.every((blockers) => blockers.includes(id)));
}

export function relatedTasks(
  taskId: string,
  nodes: Nodes,
): { upstream: ReadonlySet<string>; downstream: ReadonlySet<string> } {
  return {
    upstream: transitiveDependencies(taskId, nodes),
    downstream: new Set(
      nodes
        .filter((node) => transitiveDependencies(node.taskId, nodes).has(taskId))
        .map((node) => node.taskId),
    ),
  };
}

export function milestoneName(milestones: readonly string[] | undefined, index: number): string {
  return milestones?.[index] ?? `Step ${index + 1}`;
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

const stepLines = (nodes: Nodes) =>
  workflowSteps(nodes).map(
    (step, index) => `- Step ${index + 1}: ${step.map((node) => node.taskId).join(", ")}`,
  );

/** The cleaned names, or why they are refused. */
export function checkMilestones(nodes: Nodes, value: unknown): readonly string[] | string {
  const steps = workflowSteps(nodes);
  const fit =
    Array.isArray(value) &&
    value.length === steps.length &&
    value.every((name) => typeof name === "string" && name.trim() !== "");
  if (!fit)
    return [
      `milestones must give one name per step, in step order, named by what the step delivers. The plan has ${steps.length} steps:`,
      ...stepLines(nodes),
    ].join("\n");
  return (value as string[]).map((name) => name.trim().replace(/\s+/g, " "));
}

/** The names a change would save, or why it is refused. */
export function nextMilestones(
  before: Nodes,
  after: Nodes,
  stored: readonly string[] | undefined,
  given: unknown,
): { readonly milestones?: readonly string[] } | string {
  if (given !== undefined) {
    const checked = checkMilestones(after, given);
    return typeof checked === "string" ? checked : { milestones: checked };
  }
  if (!stored) return {};
  if (JSON.stringify(stepIds(before)) === JSON.stringify(stepIds(after)))
    return { milestones: stored };
  return [
    `This change moves subtasks between steps, so give milestones again, one per step. The new plan has ${workflowSteps(after).length} steps:`,
    ...stepLines(after),
  ].join("\n");
}
