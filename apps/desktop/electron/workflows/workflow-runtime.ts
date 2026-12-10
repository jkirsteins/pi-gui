import { randomUUID } from "node:crypto";
import type {
  ExtensionAPI,
  ExtensionContext,
  ExtensionFactory,
  ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import type { SessionRef } from "@pi-gui/session-driver";
import type { BacklogTaskList } from "../../contracts/backlog";
import {
  changePlan,
  hasCycle,
  type PlanChange,
  type PlanChangeResult,
  type PlanEdge,
  type WorkflowNode,
  type WorkflowRecord,
  type WorkflowView,
} from "../../contracts/workflows";

export const proposeEpicPlanToolName = "propose_epic_plan";
export const updateEpicPlanToolName = "update_epic_plan";
const DEFAULT_CONCURRENCY = 3;

/** What main answers: the caller is the calling thread's ref, `ctx` is the tool's own context. */
export interface WorkflowRuntimeBridge {
  readonly loadBacklog: (caller: SessionRef, ctx: ExtensionContext) => Promise<BacklogTaskList>;
  /** The workflow the caller's thread runs, or null. */
  readonly workflowOf: (
    caller: SessionRef,
    ctx: ExtensionContext,
  ) => WorkflowView | null | Promise<WorkflowView | null>;
  /** Checks the change again against the saved workflow and saves it in one step. */
  readonly changeWorkflow: (
    caller: SessionRef,
    change: PlanChange,
    ctx: ExtensionContext,
  ) => Promise<PlanChangeResult>;
  /** Saves the approved workflow; the caller's thread becomes its workflow thread. */
  readonly approve: (
    caller: SessionRef,
    workflow: Omit<WorkflowRecord, "workspaceId" | "sessionId" | "projectWorkspaceId">,
    ctx: ExtensionContext,
  ) => Promise<boolean>;
}

export interface WorkflowToolDeps extends WorkflowRuntimeBridge {
  readonly callerOf: (ctx: ExtensionContext) => SessionRef | undefined;
}

function reply(text: string) {
  return { content: [{ type: "text" as const, text }], details: {} };
}

function parseEdges(value: unknown): PlanEdge[] | string {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return "edges must be a list.";
  const edges: PlanEdge[] = [];
  for (const entry of value as Record<string, unknown>[]) {
    if (typeof entry?.task !== "string" || typeof entry.waits_on !== "string")
      return "Each edge needs task and waits_on.";
    edges.push({ task: entry.task.trim(), waitsOn: entry.waits_on.trim() });
  }
  return edges;
}

function cardMessage(
  concurrency: number,
  nodes: readonly Pick<WorkflowNode, "taskId" | "title" | "status" | "waitsOn">[],
): string {
  const open = nodes.filter((node) => node.status !== "merged");
  const done = nodes.filter((node) => node.status === "merged");
  // Titles are free text, so they stay out of the table: only IDs go in cells.
  return [
    `Concurrency: ${concurrency}`,
    "",
    "| Subtask | Waits on |",
    "| --- | --- |",
    ...open.map((node) => `| ${node.taskId} | ${node.waitsOn.join(", ") || "-"} |`),
    "",
    "Titles:",
    "",
    ...open.map((node) => `- ${node.taskId}: ${node.title.replace(/\s+/g, " ").trim()}`),
    "",
    `Done already: ${done.map((node) => node.taskId).join(", ") || "-"}.`,
  ].join("\n");
}

export function createProposeEpicPlanTool(deps: WorkflowToolDeps): ToolDefinition<any, object> {
  return {
    name: proposeEpicPlanToolName,
    label: "Propose epic plan",
    description:
      "Propose running a Backlog.md parent task as a workflow: pi-gui starts a task lead for each subtask once every subtask it waits on is merged. Use it when the user asks to run an epic as a workflow. Start from each subtask's backlog dependencies as edges. Add an edge when a subtask needs another's code or touches the same files. Use concurrency 3 unless the user says otherwise. The user approves the plan on one card.",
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
            },
            required: ["task", "waits_on"],
          },
        },
      },
      required: ["parent_task"],
    },
    async execute(_toolCallId, params, signal, _onUpdate, ctx) {
      const caller = deps.callerOf(ctx);
      if (!caller) return reply("This thread cannot start a workflow.");
      if ((await deps.workflowOf(caller, ctx)) !== null)
        return reply("This thread already runs a workflow. Use update_epic_plan to change it.");
      const input = (params ?? {}) as Record<string, unknown>;
      const parentTask = typeof input.parent_task === "string" ? input.parent_task.trim() : "";
      const concurrency = input.concurrency ?? DEFAULT_CONCURRENCY;
      if (typeof concurrency !== "number" || !Number.isInteger(concurrency) || concurrency < 1)
        return reply("concurrency must be a whole number of at least 1. No plan was stored.");
      const edges = parseEdges(input.edges);
      if (typeof edges === "string") return reply(`${edges} No plan was stored.`);

      let backlog: BacklogTaskList;
      try {
        backlog = await deps.loadBacklog(caller, ctx);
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
        waitsOn: edges.filter((edge) => edge.task === task.id).map((edge) => edge.waitsOn),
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
      const stored = await deps.approve(
        caller,
        {
          id: randomUUID(),
          parentTask: parent.id,
          parentTitle: parent.title,
          concurrency,
          nodes,
        },
        ctx,
      );
      if (!stored)
        return reply(
          "This thread already runs a workflow. Nothing was stored. Use update_epic_plan to change it.",
        );
      return reply(
        `The user approved the plan. This thread is now the workflow thread of ${parent.id}; pi-gui starts the leads and shows the board. Tell the user and end your turn.`,
      );
    },
  };
}

function parseIds(value: unknown, name: string): string[] | string {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string"))
    return `${name} must be a list of subtask IDs. Nothing was changed.`;
  return (value as string[]).map((entry) => entry.trim());
}

export function createUpdateEpicPlanTool(deps: WorkflowToolDeps): ToolDefinition<any, object> {
  return {
    name: updateEpicPlanToolName,
    label: "Update epic plan",
    description:
      "Change the epic workflow this thread runs: count failed subtasks as done, start failed subtasks again, drop waiting subtasks, or change the dependencies of subtasks that have not started. Use it after a subtask ended without a merge or when the user asks to change the plan. Always ask the user with ask_user first and do what they chose; never call it on your own. The user approves the change on one card. Merged and running subtasks keep their state.",
    promptSnippet:
      "update_epic_plan: change this thread's epic workflow after the user decided how.",
    parameters: {
      type: "object",
      properties: {
        satisfied: {
          type: "array",
          items: { type: "string" },
          description:
            "Failed subtasks to count as done, so the subtasks waiting on them may start.",
        },
        retry: {
          type: "array",
          items: { type: "string" },
          description: "Failed subtasks to start again with a new lead.",
        },
        drop: {
          type: "array",
          items: { type: "string" },
          description:
            "Waiting subtasks to remove from the workflow. Subtasks waiting on them stop waiting on them.",
        },
        edges: {
          type: "array",
          description:
            "The full new list of dependencies of the subtasks that have not started. Leave it out to keep the current ones.",
          items: {
            type: "object",
            properties: {
              task: { type: "string", description: "The subtask that waits." },
              waits_on: { type: "string", description: "The subtask it waits for." },
            },
            required: ["task", "waits_on"],
          },
        },
      },
    },
    async execute(_toolCallId, params, signal, _onUpdate, ctx) {
      const caller = deps.callerOf(ctx);
      if (!caller) return reply("This thread cannot change a workflow.");
      const workflow = await deps.workflowOf(caller, ctx);
      if (!workflow)
        return reply("This thread runs no workflow. Use propose_epic_plan to start one.");
      const input = (params ?? {}) as Record<string, unknown>;
      const satisfied = parseIds(input.satisfied, "satisfied");
      if (typeof satisfied === "string") return reply(satisfied);
      const retry = parseIds(input.retry, "retry");
      if (typeof retry === "string") return reply(retry);
      const drop = parseIds(input.drop, "drop");
      if (typeof drop === "string") return reply(drop);
      let edges: PlanEdge[] | undefined;
      if (input.edges !== undefined) {
        const parsed = parseEdges(input.edges);
        if (typeof parsed === "string") return reply(`${parsed} Nothing was changed.`);
        edges = parsed;
      }
      const seen = Object.fromEntries(workflow.nodes.map((node) => [node.taskId, node.status]));
      const change: PlanChange = { satisfied, retry, drop, seen, ...(edges ? { edges } : {}) };
      const nodes = changePlan(workflow.nodes, change);
      if (typeof nodes === "string") return reply(`${nodes} Nothing was changed.`);
      const list = (ids: readonly string[]) => ids.join(", ") || "-";
      const approved = await ctx.ui.confirm(
        `Change the ${workflow.parentTask} workflow?`,
        [
          cardMessage(workflow.concurrency, nodes),
          "",
          `Count as done: ${list(satisfied)}.`,
          `Start again: ${list(retry)}.`,
          `Drop: ${list(drop)}.`,
        ].join("\n"),
        { signal },
      );
      if (!approved)
        return reply(
          "The user did not approve the change. Nothing was changed. If a reply from them follows as a message, act on it. Otherwise ask what to change.",
        );
      const result = await deps.changeWorkflow(caller, change, ctx);
      if (!result.saved)
        return reply(
          `${result.reason} The workflow changed while the card was open. Nothing was changed. Look at the board and ask the user again.`,
        );
      return reply(
        "The user approved the change. pi-gui starts the subtasks that may start now. Tell the user and end your turn.",
      );
    },
  };
}

export function createWorkflowRuntimeExtension(deps: WorkflowToolDeps): ExtensionFactory {
  return (pi: ExtensionAPI) => {
    pi.registerTool(createProposeEpicPlanTool(deps));
    pi.registerTool(createUpdateEpicPlanTool(deps));
  };
}
