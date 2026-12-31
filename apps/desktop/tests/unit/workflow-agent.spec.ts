import { expect, test } from "@playwright/test";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { WorkflowView } from "../../contracts/workflows";
import {
  DECISION_TYPES,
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
    putQuestion: () => ({ put: false, reason: "unused" }),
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
    "put_subtask_question_to_user",
    "Design and plan approval",
    "cost",
  ])
    expect(first?.systemPrompt, text).toContain(text);

  const second = await handler({ systemPrompt: "BASE" }, {} as ExtensionContext);
  expect(second).toBeUndefined();
});

test("the workflow agent is told that it stands between the user and the leads, and which types it decides", () => {
  const epic = { parentTask: "TASK-1", parentTitle: "Epic" };
  const values = (settings = EMPTY_LEAD_DECISION_SETTINGS) =>
    resolvedValues(settings, { rootWorkspaceId: "project" });

  const defaults = workflowAgentInstructions(epic, values(), false);
  for (const text of [
    "It sends you every choice and confirmation card of a lead, and of a worker or helper thread under a lead, as a message with a question id. The user sees none of these cards: the user reads only what you put to them.",
    "The user knows the goal of the epic and has not read the code. A lead knows the code of its subtask and not the rest of the epic. You know the epic. So a lead's card never goes to the user as it is.",
    "- You decide no card yourself.",
    "- The user decides these types: Other questions, Backlog and out-of-scope findings, Intent and scope, Design and plan approval, Contract changes, Worker model switch, Skip local tests, Merge, Done. Put such a card to the user with put_subtask_question_to_user, always. You may not answer it yourself, also when you are sure of the answer: recommend that answer on your card.",
    "A card with no type of its own has the type Other questions.",
    "- Do not copy the lead's card. Say in your own words what is being decided and why it comes up now, in terms of what the user gets.",
    "when the work it asks about is not needed for the epic's goal, say so on your card and recommend that answer.",
    "Recommend one option, put it first and end its label with (recommended).",
    "- After the call, go on with other work or end your turn. The card stays open, and pi-gui passes the user's pick on by itself.",
    "- When the user replies in text and picks nothing, answer what they asked from what you know. Then pass their decision on with answer_subtask_question, decided_by user, or put the question again.",
    "Never put a question to the user in your reply text",
    "- For a question of your own, about the epic or its plan, use ask_user.",
  ])
    expect(defaults, text).toContain(text);
  const merging = workflowAgentInstructions(
    epic,
    values(withDecisionDefault(EMPTY_LEAD_DECISION_SETTINGS, "project", "merge", "lead")),
    false,
  );
  for (const instructions of [defaults, merging]) {
    for (const text of [
      "A lead's merge card follows the Merge setting, like any other card.",
      "When their reply means one of the answers the card takes, give that answer exactly as the card writes it. Otherwise give their words.",
      "A merge approval puts the pull request in the merge queue, which merges it once every required check passed on a commit that holds the latest base.",
    ])
      expect(instructions, text).toContain(text);
    expect(instructions).not.toContain("You never approve a merge");
    expect(instructions).not.toContain("merges a lead's pull request by itself");
  }
  expect(defaults).not.toContain("ask_reason");
  expect(defaults).not.toContain("decided_by workflow");

  const questions = workflowAgentInstructions(
    epic,
    values(withDecisionDefault(EMPTY_LEAD_DECISION_SETTINGS, "project", "question", "lead")),
    false,
  );
  for (const text of [
    "- You decide these types: Other questions. Answer such a card with answer_subtask_question (a confirmation with Confirm or Decline, a choice with one of its options or your own text), decided_by workflow, with a one-line reason, a cost and an impact.",
    "pick the narrower option that can be undone, and say so in the cost and the impact.",
    "Put such a card to the user only when the answer is the user's own to give: their taste, such as a look, a name or a wording, or something they said they want to decide or confirm themselves. Then call put_subtask_question_to_user with ask_reason, one sentence on why the user must answer.",
    "- The user decides these types: Backlog and out-of-scope findings, Intent and scope,",
    "- Other questions are yours to decide in this thread: for a question of your own, ask_user shows no card and takes your own decision. Ask the user anyway only when the answer is the user's own to give. Then call ask_user with ask_reason, one sentence on why the user must answer: the card shows with your reason on it.",
  ])
    expect(questions, text).toContain(text);
  expect(questions).not.toContain("You decide no card yourself.");
  expect(questions).not.toContain("For a question of your own, about the epic or its plan");

  const all = workflowAgentInstructions(
    epic,
    values(
      DECISION_TYPES.reduce(
        (settings, type) => withDecisionDefault(settings, "project", type, "lead"),
        EMPTY_LEAD_DECISION_SETTINGS,
      ),
    ),
    false,
  );
  expect(all).toContain("- The user set every type to Lead decides.");
  expect(all).not.toContain("The user decides these types");
});

test("the workflow agent is told how to finish the epic", () => {
  const text = workflowAgentInstructions(
    { parentTask: "TASK-1", parentTitle: "Epic" },
    resolvedValues(EMPTY_LEAD_DECISION_SETTINGS, { rootWorkspaceId: "project" }),
    false,
  );
  for (const line of [
    "## Finishing the epic",
    "- pi-gui tells you when no subtask is running or waiting any more: each one is merged, skipped, or ended without a merge. It cannot tell whether the epic's goal is met: that is for you to check, against the epic's backlog task, and for the user to confirm.",
    '- The epic is over when its goal is met and no subtask is left to run, or when the user says to close it. Then end this thread: bring the backlog up to date as your backlog rules say, and call set_stage with stage "done", a reason, a summary, and the outcome "completed" when the goal was reached or "closed" when the user dropped the rest. That call shows the user the Done card.',
    "- A subtask that is not finished stops the call from being true. First skip each waiting subtask with update_epic_plan, and have each running lead end its task. For a subtask that ended without a merge, find out whether its work is still wanted: ask the user when they put it off and did not drop it, and skip it only when it is not wanted.",
    "- Never tell the user that the epic is done, closed or finished without that set_stage call. Words alone leave this thread open in Discuss, with its worktree, and the user has to clean up by hand.",
    "- When the goal is not met, do not end the thread. Tell the user what is missing and which subtasks would close the gap.",
    "- When set_stage says that the task lifecycle is not active in this folder, this thread has no stage to end. Bring the backlog up to date, tell the user that the epic is finished, and say that they can archive this thread.",
  ])
    expect(text.split("\n"), line).toContain(line);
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
