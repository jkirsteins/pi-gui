import { randomUUID } from "node:crypto";
import type {
  ExtensionAPI,
  ExtensionContext,
  ExtensionFactory,
  ExtensionUIDialogOptions,
  ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import type { SessionRef } from "@pi-gui/session-driver";
import type { BacklogTaskList } from "../../contracts/backlog";
import type { AnswerDecision, AnswerResult } from "./app-store-workflows";
import {
  decisionEntryMessage,
  type DecisionTexts,
  type LeadDecisionType,
  type LeadDecisionValue,
} from "../../contracts/lead-decisions";
import {
  checkMilestones,
  nextMilestones,
  planShape,
  workflowSteps,
} from "../../contracts/workflow-order";
import { workflowAgentInstructions } from "./workflow-agent-prompt";
import {
  changePlan,
  hasCycle,
  type AddedNode,
  type PlanChange,
  type PlanChangeResult,
  type PlanEdge,
  type WorkflowNode,
  type WorkflowRecord,
  type WorkflowView,
} from "../../contracts/workflows";

export const proposeEpicPlanToolName = "propose_epic_plan";
export const updateEpicPlanToolName = "update_epic_plan";
export const answerSubtaskQuestionToolName = "answer_subtask_question";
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
  /** The caller's lead decision settings, resolved for its thread. */
  readonly decisionValues: (
    caller: SessionRef,
    ctx: ExtensionContext,
  ) =>
    | Readonly<Record<LeadDecisionType, LeadDecisionValue>>
    | Promise<Readonly<Record<LeadDecisionType, LeadDecisionValue>>>;
  /** Whether the caller changes its own workflow plan with no card. */
  readonly decidesPlanChanges: (
    caller: SessionRef,
    ctx: ExtensionContext,
  ) => boolean | Promise<boolean>;
  /** Answers an open card of a lead of the caller's workflow that goes to the workflow lead. */
  readonly answerQuestion: (
    caller: SessionRef,
    input: { questionId: string; answer: string; decision?: AnswerDecision },
    ctx: ExtensionContext,
  ) => Promise<AnswerResult>;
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

/** A reply for a call that did not do its work; the transcript marks it. */
function refused(text: string) {
  return { ...reply(text), details: { error: text } };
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

/** Backslash-escapes every ASCII punctuation mark, so Markdown shows the text as typed. */
const markdownLiteral = (text: string) => text.replace(/[!-/:-@[-`{-~]/g, "\\$&");

function cardMessage(
  concurrency: number,
  nodes: readonly Pick<WorkflowNode, "taskId" | "title" | "status" | "waitsOn" | "ordinal">[],
  milestones: readonly string[] | undefined,
): string {
  const open = nodes.filter((node) => node.status !== "merged" && node.status !== "skipped");
  const skipped = nodes.filter((node) => node.status === "skipped");
  const done = nodes.filter((node) => node.status === "merged");
  // Titles are free text, so they stay out of the table: only IDs go in cells.
  return [
    `Concurrency: ${concurrency}`,
    "",
    ...(milestones
      ? [
          "Milestones:",
          "",
          ...workflowSteps(nodes as WorkflowNode[]).map(
            (step, index) =>
              `${index + 1}. ${markdownLiteral(milestones[index]!)}: ${step.map((node) => node.taskId).join(", ")}`,
          ),
          "",
        ]
      : []),
    "| Subtask | Waits on |",
    "| --- | --- |",
    ...open.map((node) => `| ${node.taskId} | ${node.waitsOn.join(", ") || "-"} |`),
    "",
    "Titles:",
    "",
    ...open.map((node) => `- ${node.taskId}: ${node.title.replace(/\s+/g, " ").trim()}`),
    "",
    `Done already: ${done.map((node) => node.taskId).join(", ") || "-"}.`,
    ...(skipped.length ? [`Skipped: ${skipped.map((node) => node.taskId).join(", ")}.`] : []),
  ].join("\n");
}

export function createProposeEpicPlanTool(deps: WorkflowToolDeps): ToolDefinition<any, object> {
  return {
    name: proposeEpicPlanToolName,
    label: "Propose epic plan",
    description:
      "Propose running a Backlog.md parent task as a workflow: pi-gui starts a task lead for each subtask once every subtask it waits on is merged. Use it when the user asks to run an epic as a workflow. Start from each subtask's backlog dependencies as edges. Add an edge when a subtask needs another's code or touches the same files. Use concurrency 3 unless the user says otherwise. Name each milestone (step) by its outcome, what the group delivers, for example \"Reusable Rust libraries\", never by a step number or task IDs. The user approves the plan on one card.",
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
        milestones: {
          type: "array",
          items: { type: "string" },
          description:
            'One name per step, in step order. Step 1 holds the subtasks that wait on nothing; each later step follows the deepest dependency of its subtasks. Name each by its outcome, what the step delivers, for example "Reusable Rust libraries", not by a step number or task IDs.',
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
      const milestones = checkMilestones(nodes, input.milestones);
      if (typeof milestones === "string") return reply(`${milestones}\nNo plan was stored.`);
      const approved = await ctx.ui.confirm(
        `Run ${parent.id} as a workflow?`,
        cardMessage(concurrency, nodes, milestones),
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
          milestones,
          nodes,
        },
        ctx,
      );
      if (!stored)
        return reply(
          "This thread already runs a workflow. Nothing was stored. Use update_epic_plan to change it.",
        );
      return {
        ...reply(
          `The user approved the plan. This thread is now the workflow thread of ${parent.id}; pi-gui starts the leads and shows the board. Tell the user and end your turn.`,
        ),
        details: { workflowApproved: true },
      };
    },
  };
}

function parseIds(value: unknown, name: string): string[] | string {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string"))
    return `${name} must be a list of subtask IDs. Nothing was changed.`;
  return (value as string[]).map((entry) => entry.trim());
}

const PLAN_DECISION_FIELDS = ["why", "cost", "impact"] as const;

/** The caller's `lead_decisions.design`, or the refusal that says what is missing. */
function planDecision(input: unknown): DecisionTexts | string {
  const entry = (input as { design?: Record<string, unknown> } | undefined)?.design;
  const text = (field: (typeof PLAN_DECISION_FIELDS)[number]) => {
    const value = entry?.[field];
    return typeof value === "string" ? oneLine(value) : "";
  };
  const missing = PLAN_DECISION_FIELDS.filter((field) => !text(field));
  if (missing.length > 0)
    return `Design and plan approval is set to Lead decides, so you decide this change and no card is shown. Pass lead_decisions.design with why, cost and impact, each a short text. Missing: ${missing.join(", ")}. Nothing was changed.`;
  return { why: text("why"), cost: text("cost"), impact: text("impact") };
}

/** What a saved plan change did, in one line. */
function planChangeText(
  parentTask: string,
  before: readonly Pick<WorkflowNode, "taskId" | "waitsOn">[],
  after: readonly Pick<WorkflowNode, "taskId" | "waitsOn">[],
  change: {
    satisfied: readonly string[];
    skip: readonly string[];
    drop: readonly string[];
    add: readonly string[];
  },
  milestones: readonly string[] | undefined,
): string {
  const edgesOf = (node: Pick<WorkflowNode, "waitsOn">) => [...node.waitsOn].sort().join();
  const old = new Map(before.map((node) => [node.taskId, edgesOf(node)]));
  const moved = after.filter((node) => old.get(node.taskId) !== edgesOf(node));
  return [
    `Changed the ${parentTask} workflow.`,
    ...(change.satisfied.length ? [`Count as done: ${change.satisfied.join(", ")}.`] : []),
    ...(change.skip.length ? [`Skip: ${change.skip.join(", ")}.`] : []),
    ...(change.drop.length ? [`Drop: ${change.drop.join(", ")}.`] : []),
    ...(change.add.length ? [`Add: ${change.add.join(", ")}.`] : []),
    ...moved.map((node) => `${node.taskId} waits on ${node.waitsOn.join(", ") || "nothing"}.`),
    ...(milestones ? [`Milestones: ${milestones.map(oneLine).join(", ")}.`] : []),
  ].join(" ");
}

export function createUpdateEpicPlanTool(deps: WorkflowToolDeps): ToolDefinition<any, object> {
  return {
    name: updateEpicPlanToolName,
    label: "Update epic plan",
    description:
      "Change the epic workflow this thread runs: count failed subtasks as done, skip waiting or failed subtasks, drop waiting subtasks, add subtasks filed under the parent after the plan was approved, or change the dependencies of subtasks that have not started. Use it after a subtask ended without a merge or when the user asks to change the plan. When Design and plan approval is Ask me for this thread, always ask the user with ask_user first and do what they chose; never call it on your own, and the user approves the change on one card. When it is Lead decides, decide yourself and pass lead_decisions.design with why, cost and impact; no card is shown. Merged and running subtasks keep their state. milestones renames the steps; a change that moves subtasks between steps must give milestones again, named by outcome.",
    promptSnippet:
      "update_epic_plan: change this thread's epic workflow, as the Design and plan approval setting lets you.",
    parameters: {
      type: "object",
      properties: {
        satisfied: {
          type: "array",
          items: { type: "string" },
          description:
            "Failed subtasks to count as done, so the subtasks waiting on them may start.",
        },
        skip: {
          type: "array",
          items: { type: "string" },
          description:
            "Waiting or failed subtasks to leave out of this run. They stay on the board as Skipped, count as neither done nor failed, and no longer block. Their backlog tasks stay open.",
        },
        drop: {
          type: "array",
          items: { type: "string" },
          description:
            "Waiting subtasks to remove from the workflow. Subtasks waiting on them stop waiting on them.",
        },
        add: {
          type: "array",
          items: { type: "string" },
          description:
            "Subtasks of the workflow's parent task to add to the workflow, for example ones filed under the parent after the plan was approved. Give their dependencies in edges. A subtask already Done in the backlog joins as merged.",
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
        milestones: {
          type: "array",
          items: { type: "string" },
          description:
            "The full new list of milestone names, one per step in step order, named by outcome, not by a step number or task IDs. Required when the change moves subtasks between steps.",
        },
        lead_decisions: {
          type: "object",
          description:
            "Your own decision, when Design and plan approval is Lead decides for this thread. Ignored when the user decides.",
          properties: {
            design: {
              type: "object",
              properties: {
                why: {
                  type: "string",
                  description: "Why you decide this way. One or two short sentences.",
                },
                cost: {
                  type: "string",
                  description: 'What this change costs. Say "None." when it costs nothing.',
                },
                impact: {
                  type: "string",
                  description: "What this change does for the user and the epic.",
                },
              },
            },
          },
        },
      },
    },
    async execute(_toolCallId, params, signal, _onUpdate, ctx) {
      const caller = deps.callerOf(ctx);
      if (!caller) return refused("This thread cannot change a workflow.");
      const workflow = await deps.workflowOf(caller, ctx);
      if (!workflow)
        return refused("This thread runs no workflow. Use propose_epic_plan to start one.");
      const input = (params ?? {}) as Record<string, unknown>;
      const satisfied = parseIds(input.satisfied, "satisfied");
      if (typeof satisfied === "string") return refused(satisfied);
      const skip = parseIds(input.skip, "skip");
      if (typeof skip === "string") return refused(skip);
      const drop = parseIds(input.drop, "drop");
      if (typeof drop === "string") return refused(drop);
      const add = parseIds(input.add, "add");
      if (typeof add === "string") return refused(add);
      let edges: PlanEdge[] | undefined;
      if (input.edges !== undefined) {
        const parsed = parseEdges(input.edges);
        if (typeof parsed === "string") return refused(`${parsed} Nothing was changed.`);
        edges = parsed;
      }
      const seen = Object.fromEntries(workflow.nodes.map((node) => [node.taskId, node.status]));
      const added: AddedNode[] = [];
      if (add.length > 0) {
        let backlog: BacklogTaskList;
        try {
          backlog = await deps.loadBacklog(caller, ctx);
        } catch (error) {
          return refused(
            `The backlog could not be read: ${error instanceof Error ? error.message : String(error)} Nothing was changed.`,
          );
        }
        const subtasks = backlog.tasks.filter((task) => task.parentTaskId === workflow.parentTask);
        const doneStatus = backlog.statuses[backlog.statuses.length - 1];
        for (const [index, id] of add.entries()) {
          if (add.indexOf(id) < index)
            return refused(`${id} is named twice in add. Nothing was changed.`);
          if (workflow.nodes.some((node) => node.taskId === id))
            return refused(`${id} is already in the workflow. Nothing was changed.`);
          const task = subtasks.find((entry) => entry.id === id);
          if (!task)
            return refused(
              `${id} is not a subtask of ${workflow.parentTask}. Nothing was changed.`,
            );
          added.push({
            taskId: task.id,
            title: task.title,
            ordinal: task.ordinal ?? subtasks.indexOf(task),
            status: task.status === doneStatus ? "merged" : "waiting",
          });
        }
      }
      const plan: Omit<PlanChange, "shown"> = {
        satisfied,
        skip,
        drop,
        seen,
        ...(added.length ? { add: added } : {}),
        ...(edges ? { edges } : {}),
      };
      const nodes = changePlan(workflow.nodes, plan);
      if (typeof nodes === "string") return refused(`${nodes} Nothing was changed.`);
      const next = nextMilestones(workflow.nodes, nodes, workflow.milestones, input.milestones);
      if (typeof next === "string") return refused(`${next} Nothing was changed.`);
      const change: PlanChange = {
        ...plan,
        ...(input.milestones !== undefined && next.milestones
          ? { milestones: next.milestones }
          : {}),
        shown: planShape(nodes, next.milestones),
      };
      if (await deps.decidesPlanChanges(caller, ctx)) {
        const decision = planDecision(input.lead_decisions);
        if (typeof decision === "string") return refused(decision);
        const what = planChangeText(
          workflow.parentTask,
          workflow.nodes,
          nodes,
          { satisfied, skip, drop, add },
          change.milestones,
        );
        const result = await deps.changeWorkflow(
          caller,
          { ...change, decision: decisionEntryMessage("design", "workflow-lead", what, decision) },
          ctx,
        );
        if (!result.saved)
          return refused(
            `${result.reason} Nothing was changed. Look at the board and decide again.`,
          );
        return reply(
          "You changed the plan. The decision is shown in this thread. pi-gui starts the subtasks that may start now. Tell the user and end your turn.",
        );
      }
      const list = (ids: readonly string[]) => ids.join(", ") || "-";
      const approved = await ctx.ui.confirm(
        `Change the ${workflow.parentTask} workflow?`,
        [
          cardMessage(workflow.concurrency, nodes, next.milestones),
          "",
          `Count as done: ${list(satisfied)}.`,
          `Skip: ${list(skip)}.`,
          `Drop: ${list(drop)}.`,
          `Add: ${list(add)}.`,
        ].join("\n"),
        { signal, decisionType: "design" } as ExtensionUIDialogOptions,
      );
      if (!approved)
        return refused(
          "The user did not approve the change. Nothing was changed. If a reply from them follows as a message, act on it. Otherwise ask what to change.",
        );
      const result = await deps.changeWorkflow(caller, change, ctx);
      if (!result.saved)
        return refused(
          `${result.reason} The workflow changed while the card was open. Nothing was changed. Look at the board and ask the user again.`,
        );
      return reply(
        "The user approved the change. pi-gui starts the subtasks that may start now. Tell the user and end your turn.",
      );
    },
  };
}

const oneLine = (text: string) => text.trim().replace(/\s+/g, " ");

export function answerRecord(
  result: { taskId?: string; title?: string; from?: string; question: string },
  answer: string,
  reason: string,
): string {
  const where = result.taskId ? ` of ${result.taskId} (${result.title})` : "";
  return [
    result.from
      ? `Answered a card from the ${result.from} thread${where}: ${result.question}`
      : `Answered a question from ${result.taskId} (${result.title}): ${result.question}`,
    `Answer: ${answer}`,
    "Decided by: the user",
    `Reason: ${oneLine(reason)}`,
  ].join("\n");
}

/** A message the tool puts in the workflow thread's transcript. */
export interface AnswerMessage {
  readonly customType: string;
  readonly content: string;
  readonly details?: unknown;
}

export function createAnswerSubtaskQuestionTool(
  deps: WorkflowToolDeps,
  record: (message: AnswerMessage) => void,
): ToolDefinition<any, object> {
  return {
    name: answerSubtaskQuestionToolName,
    label: "Answer subtask question",
    description:
      "Answer an open card that goes to you: a card of a thread under this thread (a subtask lead of the epic workflow this thread runs, a worker or a helper) whose decision type is set to Lead decides for this thread. A card with no type of its own has the type Other questions. pi-gui sends each such card to this thread as a message with its question id. A choice takes one of its options or your own text; a confirmation takes Confirm or Decline. When you decide, give a reason, a cost and an impact. To pass on an answer the user gave you, use decided_by user. Every answer is shown in this thread and in the thread that raised the card, with who decided. Cards of a type the user decides wait for the user, who answers them in this thread; this tool cannot answer them.",
    promptSnippet:
      "answer_subtask_question: answer a card of a thread under this thread, with who decided, why, the cost and the impact.",
    parameters: {
      type: "object",
      properties: {
        question_id: {
          type: "string",
          description: "The question id from the workflow's message.",
        },
        answer: {
          type: "string",
          description:
            "The answer: one of the options, or your own text. For a confirmation, Confirm or Decline.",
        },
        decided_by: {
          type: "string",
          enum: ["workflow", "user"],
          description: "workflow when you decided, user when you pass on the user's answer.",
        },
        reason: { type: "string", description: "Why, in one line." },
        cost: {
          type: "string",
          description:
            'What the answer costs. Say "None." when nothing. Required when workflow decided.',
        },
        impact: {
          type: "string",
          description: "What the answer changes. Required when workflow decided.",
        },
      },
      required: ["question_id", "answer", "decided_by", "reason"],
    },
    async execute(toolCallId, params, _signal, _onUpdate, ctx) {
      const caller = deps.callerOf(ctx);
      if (!caller) return refused("This thread cannot answer a subtask question.");
      const input = (params ?? {}) as Record<string, unknown>;
      const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
      const questionId = text(input.question_id);
      const answer = text(input.answer);
      const reason = oneLine(text(input.reason));
      const cost = oneLine(text(input.cost));
      const impact = oneLine(text(input.impact));
      const decidedBy = input.decided_by;
      if (!questionId || !answer || !reason || (decidedBy !== "workflow" && decidedBy !== "user"))
        return refused(
          "Give the question id, the answer, decided_by (workflow or user) and a one-line reason. Nothing was answered.",
        );
      if (decidedBy === "workflow" && (!cost || !impact))
        return refused(
          "Your own decision needs a cost and an impact as well as a reason. Nothing was answered.",
        );
      const result = await deps.answerQuestion(
        caller,
        {
          questionId,
          answer,
          decision: {
            decidedBy,
            reason,
            ...(decidedBy === "workflow" ? { cost, impact } : {}),
          },
        },
        ctx,
      );
      if (!result.answered) return refused(result.reason);
      if (decidedBy === "workflow" && result.entry)
        record({
          customType: result.entry.customType,
          content: result.entry.content,
          details: { ...result.entry.details, toolCallId },
        });
      else
        record({
          customType: "workflow-answer",
          content: answerRecord(result, answer, reason),
          details: { toolCallId },
        });
      return reply(
        result.from
          ? `The answer went to the ${result.from} thread. It is shown in this thread.`
          : `The answer went to the lead of ${result.taskId}. It is shown in this thread.`,
      );
    },
  };
}

export function createWorkflowRuntimeExtension(deps: WorkflowToolDeps): ExtensionFactory {
  return (pi: ExtensionAPI) => {
    const record = (message: AnswerMessage) => pi.sendMessage({ ...message, display: true });
    pi.registerTool(createProposeEpicPlanTool(deps));
    pi.registerTool(createUpdateEpicPlanTool(deps));
    pi.registerTool(createAnswerSubtaskQuestionTool(deps, record));
    pi.on("before_agent_start", async (event, ctx) => {
      const caller = deps.callerOf(ctx);
      if (!caller) return undefined;
      try {
        const workflow = await deps.workflowOf(caller, ctx);
        if (!workflow) return undefined;
        const instructions = workflowAgentInstructions(
          workflow,
          await deps.decisionValues(caller, ctx),
          await deps.decidesPlanChanges(caller, ctx),
        );
        return { systemPrompt: `${event.systemPrompt}\n\n${instructions}` };
      } catch (error) {
        console.error("[workflows] could not look up the workflow of a thread", error);
        return undefined;
      }
    });
  };
}
