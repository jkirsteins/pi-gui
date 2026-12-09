import { randomUUID } from "node:crypto";
import type {
  ExtensionAPI,
  ExtensionContext,
  ExtensionFactory,
  ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import type { SessionRef } from "@pi-gui/session-driver";
import type { BacklogTaskList } from "../../contracts/backlog";
import type {
  WorkflowEdge,
  WorkflowEdgeKind,
  WorkflowNode,
  WorkflowRecord,
} from "../../contracts/workflows";

export const proposeEpicPlanToolName = "propose_epic_plan";
const DEFAULT_CONCURRENCY = 3;

export interface WorkflowToolDeps {
  readonly callerOf: (ctx: ExtensionContext) => SessionRef | undefined;
  readonly loadBacklog: (caller: SessionRef) => Promise<BacklogTaskList>;
  readonly hasWorkflow: (caller: SessionRef) => boolean;
  /** Saves the approved workflow; the caller's thread becomes its workflow thread. */
  readonly approve: (
    caller: SessionRef,
    workflow: Omit<WorkflowRecord, "workspaceId" | "sessionId" | "projectWorkspaceId">,
  ) => Promise<void>;
}

interface PlanEdge {
  readonly task: string;
  readonly waitsOn: string;
  readonly kind: WorkflowEdgeKind;
}

function reply(text: string) {
  return { content: [{ type: "text" as const, text }], details: {} };
}

function parseEdges(value: unknown): PlanEdge[] | string {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return "edges must be a list.";
  const edges: PlanEdge[] = [];
  for (const entry of value as Record<string, unknown>[]) {
    const kind = entry?.kind;
    if (
      typeof entry?.task !== "string" ||
      typeof entry.waits_on !== "string" ||
      (kind !== "design" && kind !== "order")
    ) {
      return 'Each edge needs task, waits_on and kind ("design" or "order").';
    }
    edges.push({ task: entry.task.trim(), waitsOn: entry.waits_on.trim(), kind });
  }
  return edges;
}

function hasCycle(ids: readonly string[], edges: readonly PlanEdge[]): boolean {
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

function cardMessage(concurrency: number, nodes: readonly WorkflowNode[]): string {
  const open = nodes.filter((node) => node.status !== "merged");
  const done = nodes.filter((node) => node.status === "merged");
  const label = (edge: WorkflowEdge) =>
    `${edge.taskId} (${edge.kind === "design" ? "design dependency" : "order-only"})`;
  const rows = open.map(
    (node) => `| ${node.taskId} | ${node.title} | ${node.waitsOn.map(label).join(", ") || "-"} |`,
  );
  return [
    `Concurrency: ${concurrency}`,
    "",
    "| Subtask | Title | Waits on |",
    "| --- | --- | --- |",
    ...rows,
    "",
    `Done already: ${done.map((node) => node.taskId).join(", ") || "-"}.`,
    "",
    "A design dependency waits for the merge before the design starts. An order-only dependency lets the design start now; only the build waits for the merge.",
  ].join("\n");
}

export function createProposeEpicPlanTool(deps: WorkflowToolDeps): ToolDefinition<any, object> {
  return {
    name: proposeEpicPlanToolName,
    label: "Propose epic plan",
    description:
      'Propose running a Backlog.md parent task as a workflow: pi-gui starts a task lead for each subtask once its dependencies are merged. Use it when the user asks to run an epic as a workflow. Start from each subtask\'s backlog dependencies as "design" edges. Use "order" when the specs are independent but the subtasks touch the same files. Use concurrency 3 unless the user says otherwise. The user approves the plan on one card.',
    promptSnippet:
      "propose_epic_plan: show the user one card to run a backlog parent task as a workflow.",
    parameters: {
      type: "object",
      properties: {
        parent_task: {
          type: "string",
          description: "Backlog parent task ID, for example TASK-204.",
        },
        concurrency: { type: "number", description: "Most leads running at once. Default 3." },
        edges: {
          type: "array",
          description: "Subtask dependencies.",
          items: {
            type: "object",
            properties: {
              task: { type: "string", description: "The subtask that waits." },
              waits_on: { type: "string", description: "The subtask it waits for." },
              kind: { type: "string", description: '"design" or "order".' },
            },
            required: ["task", "waits_on", "kind"],
          },
        },
      },
      required: ["parent_task"],
    },
    async execute(_toolCallId, params, signal, _onUpdate, ctx) {
      const caller = deps.callerOf(ctx);
      if (!caller) return reply("This thread cannot start a workflow.");
      if (deps.hasWorkflow(caller)) return reply("This thread already runs a workflow.");
      const input = (params ?? {}) as Record<string, unknown>;
      const parentTask = typeof input.parent_task === "string" ? input.parent_task.trim() : "";
      const concurrency = input.concurrency ?? DEFAULT_CONCURRENCY;
      if (typeof concurrency !== "number" || !Number.isInteger(concurrency) || concurrency < 1)
        return reply("concurrency must be a whole number of at least 1. No plan was stored.");
      const edges = parseEdges(input.edges);
      if (typeof edges === "string") return reply(`${edges} No plan was stored.`);

      let backlog: BacklogTaskList;
      try {
        backlog = await deps.loadBacklog(caller);
      } catch (error) {
        return reply(
          `The backlog could not be read: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      const parent = backlog.tasks.find((task) => task.id === parentTask);
      if (!parent) return reply(`${parentTask || "The parent task"} is not a task in the backlog.`);
      const subtasks = backlog.tasks.filter((task) => task.parentTaskId === parent.id);
      if (subtasks.length === 0) return reply(`${parent.id} has no subtasks.`);
      const ids = subtasks.map((task) => task.id);
      for (const edge of edges) {
        if (!ids.includes(edge.task) || !ids.includes(edge.waitsOn))
          return reply(
            `The edge ${edge.task} waits on ${edge.waitsOn} names a task that is not a subtask of ${parent.id}. No plan was stored.`,
          );
      }
      if (hasCycle(ids, edges))
        return reply("The edges form a cycle, so nothing could start. No plan was stored.");

      const doneStatus = backlog.statuses[backlog.statuses.length - 1];
      const nodes: WorkflowNode[] = subtasks.map((task, index) => ({
        taskId: task.id,
        title: task.title,
        ordinal: task.ordinal ?? index,
        waitsOn: edges
          .filter((edge) => edge.task === task.id)
          .map((edge) => ({ taskId: edge.waitsOn, kind: edge.kind })),
        status: task.status === doneStatus ? "merged" : "waiting",
      }));
      const approved = await ctx.ui.confirm(
        `Run ${parent.id} as a workflow?`,
        cardMessage(concurrency, nodes),
        { signal },
      );
      if (!approved)
        return reply(
          "The user did not approve the plan. Nothing was stored. If a reply from them follows as a message, act on it. Otherwise ask what to change.",
        );
      await deps.approve(caller, {
        id: randomUUID(),
        parentTask: parent.id,
        parentTitle: parent.title,
        concurrency,
        nodes,
      });
      return reply(
        `The user approved the plan. This thread is now the workflow thread of ${parent.id}; pi-gui starts the leads and shows the board. Tell the user and end your turn.`,
      );
    },
  };
}

export function createWorkflowRuntimeExtension(deps: WorkflowToolDeps): ExtensionFactory {
  return (pi: ExtensionAPI) => pi.registerTool(createProposeEpicPlanTool(deps));
}
