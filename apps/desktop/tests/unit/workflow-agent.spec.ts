import { expect, test } from "@playwright/test";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { WorkflowView } from "../../contracts/workflows";
import {
  resolvedValues,
  withDecisionDefault,
  EMPTY_LEAD_DECISION_SETTINGS,
} from "../../contracts/lead-decisions";
import { workflowAgentInstructions } from "../../electron/workflows/workflow-agent-prompt";
import { createWorkflowRuntimeExtension } from "../../electron/workflows/workflow-runtime";

type Handler = (
  event: { systemPrompt: string },
  ctx: ExtensionContext,
) => Promise<{ systemPrompt?: string } | undefined>;

test("the workflow agent instructions load only in workflow threads", async () => {
  const handlers = new Map<string, Handler>();
  const pi = {
    on: (name: string, handler: Handler) => handlers.set(name, handler),
    registerTool: () => undefined,
    sendMessage: () => undefined,
  };
  let calls = 0;
  const workflow = {
    id: "w",
    workspaceId: "ws",
    sessionId: "wf",
    parentTask: "TASK-1",
    parentTitle: "Epic",
    concurrency: 3,
    nodes: [],
  } as WorkflowView;
  await createWorkflowRuntimeExtension({
    callerOf: () => ({ workspaceId: "ws", sessionId: "wf" }),
    workflowOf: () => (calls++ === 0 ? workflow : null),
    loadBacklog: async () => {
      throw new Error("unused");
    },
    changeWorkflow: async () => ({ saved: false, reason: "unused" }),
    answerQuestion: async () => ({ answered: false, reason: "unused" }),
    decisionValues: () =>
      resolvedValues(
        withDecisionDefault(EMPTY_LEAD_DECISION_SETTINGS, "project", "design", "lead"),
        {
          rootWorkspaceId: "project",
        },
      ),
    decidesPlanChanges: () => false,
    approve: async () => true,
  })(pi as unknown as ExtensionAPI);

  const handler = handlers.get("before_agent_start")!;
  const first = await handler({ systemPrompt: "BASE" }, {} as ExtensionContext);
  expect(first?.systemPrompt?.startsWith("BASE")).toBe(true);
  for (const text of [
    "You run an epic workflow",
    "TASK-1",
    "backlog task",
    "smallest change that solves the subtask's problem",
    "acceptance criteria are a proposal",
    "small pull request",
    "ask_user",
    "answer_subtask_question",
    "Design and plan approval",
    "cost",
  ])
    expect(first?.systemPrompt, text).toContain(text);

  const second = await handler({ systemPrompt: "BASE" }, {} as ExtensionContext);
  expect(second).toBeUndefined();
});

test("the workflow agent is told that the user decides every type, or which types it decides", () => {
  const epic = { parentTask: "TASK-1", parentTitle: "Epic" };
  const values = (settings = EMPTY_LEAD_DECISION_SETTINGS) =>
    resolvedValues(settings, { rootWorkspaceId: "project" });

  const defaults = workflowAgentInstructions(epic, values(), false);
  expect(defaults).toContain(
    "The user decides every type. Every card of a lead shows to the user in this thread.",
  );
  expect(defaults).not.toContain("except subtask questions");

  const questions = workflowAgentInstructions(
    epic,
    values(withDecisionDefault(EMPTY_LEAD_DECISION_SETTINGS, "project", "question", "lead")),
    false,
  );
  expect(questions).toContain("to Lead decides for this thread: Other questions.");
  expect(questions).toContain(
    "A card of such a type, from a lead or from a worker or helper thread under a lead, goes to you as a message",
  );
  expect(questions).toContain("A card with no type of its own has the type Other questions.");
  expect(questions).not.toContain("The user decides every type.");
});

test("the workflow agent is told to ask the user only while Other questions is Ask me", () => {
  const epic = { parentTask: "TASK-1", parentTitle: "Epic" };
  const asks = workflowAgentInstructions(
    epic,
    resolvedValues(EMPTY_LEAD_DECISION_SETTINGS, { rootWorkspaceId: "project" }),
    false,
  );
  expect(asks).toContain("Ask the user with ask_user instead of answering when");
  expect(asks).toContain("pick the narrower one, or ask the user.");

  const decides = workflowAgentInstructions(
    epic,
    resolvedValues(
      withDecisionDefault(EMPTY_LEAD_DECISION_SETTINGS, "project", "question", "lead"),
      { rootWorkspaceId: "project" },
    ),
    false,
  );
  expect(decides).not.toContain("Ask the user with ask_user");
  expect(decides).not.toContain("or ask the user");
  expect(decides).toContain(
    "Other questions are yours to decide in this thread: ask_user shows no card and takes your own decision.",
  );
  expect(decides).toContain(
    "Ask the user anyway only when the answer is the user's own to give: their taste, such as a look, a name or a wording, or something they said they want to decide or confirm themselves. Then call ask_user with ask_reason, one sentence on why the user must answer: the card shows with your reason on it.",
  );
  expect(decides).toContain("Never put a question to the user in your reply text");
  expect(asks).not.toContain("ask_reason");
  expect(decides).toContain("pick the narrower option that can be undone");
});

test("the workflow agent is told who decides plan changes", () => {
  const epic = { parentTask: "TASK-1", parentTitle: "Epic" };
  const values = resolvedValues(EMPTY_LEAD_DECISION_SETTINGS, { rootWorkspaceId: "project" });
  const decides = workflowAgentInstructions(epic, values, true);
  for (const text of [
    "It joins the running workflow only when you add it with update_epic_plan.",
    "Changes to this workflow's plan are yours to decide.",
    "lead_decisions.design",
  ])
    expect(decides).toContain(text);
  expect(decides).not.toContain("only when the user agrees");
  const asks = workflowAgentInstructions(epic, values, false);
  expect(asks).toContain(
    "It joins the running workflow only when the user agrees and you add it with update_epic_plan.",
  );
  expect(asks).not.toContain("Changes to this workflow's plan are yours to decide.");
});
