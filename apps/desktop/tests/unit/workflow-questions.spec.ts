import { expect, test } from "@playwright/test";
import type { HostUiResponse, SessionRef } from "@pi-gui/session-driver";
import type { SessionExtensionDialogRecord } from "../../contracts/desktop-state";
import type { WorkflowNode, WorkflowRecord } from "../../contracts/workflows";
import {
  createWorkflowOwner,
  type AnswerResult,
  type WorkflowOwnerHost,
} from "../../electron/workflows/app-store-workflows";
import {
  createAnswerSubtaskQuestionTool,
  type AnswerMessage,
} from "../../electron/workflows/workflow-runtime";
import type { DesktopAppState } from "../../contracts/desktop-state";
import {
  resolvedValues,
  withDecisionDefault,
  EMPTY_LEAD_DECISION_SETTINGS,
  type LeadDecisionType,
} from "../../contracts/lead-decisions";
import { leadCardsForUser } from "../../contracts/workflow-cards";
import { workflowView } from "../../contracts/workflows";
import { cardRoutingFake, session, workspace } from "./card-routing-fake";

const ref = (sessionId: string): SessionRef => ({ workspaceId: "ws", sessionId });

function lead(taskId: string, ordinal: number, sessionId: string): WorkflowNode {
  return {
    taskId,
    title: `Title ${taskId}`,
    ordinal,
    waitsOn: [],
    status: "running",
    lead: { ...ref(sessionId), path: `/tmp/${sessionId}` },
  };
}

function workflow(id: string, thread: string, nodes: WorkflowNode[]): WorkflowRecord {
  return {
    id,
    workspaceId: "ws",
    sessionId: thread,
    projectWorkspaceId: "project",
    parentTask: `EPIC-${id}`,
    parentTitle: "Epic",
    concurrency: 3,
    nodes,
  };
}

const ask = (requestId: string): SessionExtensionDialogRecord => ({
  kind: "select",
  requestId,
  title: "Which database?\n\nBoth work.",
  options: ["Postgres", "SQLite"],
  askUser: true,
});

test("only the workflow's own lead questions are relayed and answered, once each", async () => {
  const workflows = [
    workflow("W1", "wf-1", [lead("TASK-1.2", 1, "L1"), lead("TASK-1.3", 2, "L2")]),
    workflow("W2", "wf-2", [lead("TASK-2.2", 1, "L3")]),
  ];
  const dialogs: Record<string, SessionExtensionDialogRecord[]> = {
    L1: [
      ask("q1"),
      {
        kind: "confirm",
        requestId: "d1",
        title: "Approve design: A",
        message: "Design A",
        decisionType: "design",
      },
    ],
    L2: [
      {
        kind: "select",
        requestId: "m1",
        title: "PR #7 is ready. Merge it?",
        options: ["Merge", "Not yet"],
        decisionType: "merge",
      },
    ],
    L3: [ask("q3")],
    X: [ask("q9")],
  };
  let rejectNext = false;
  let hold: Promise<void> = Promise.resolve();
  const delivered: { ref: SessionRef; text: string }[] = [];
  const responded: { ref: SessionRef; response: HostUiResponse }[] = [];
  const host: WorkflowOwnerHost = {
    workflows: () => workflows,
    saveWorkflows: async () => undefined,
    workspacePath: () => undefined,
    isArchived: () => false,
    isArchiving: () => false,
    isRunning: () => false,
    archiveLead: async () => undefined,
    publishWorkflows: () => undefined,
    threadTitle: () => "Epic thread",
    startLead: async () => {
      throw new Error("not expected");
    },
    deliver: async (to, text) => {
      delivered.push({ ref: to, text });
    },
    pendingDialogs: (of) => dialogs[of.sessionId] ?? [],
    ...cardRoutingFake({
      workflows: () => workflows,
      openThreads: () => Object.keys(dialogs).map(ref),
      workspaces: () => [
        workspace(
          "ws",
          "primary",
          ["wf-1", "wf-2", "L1", "L2", "L3", "X"].map((id) => session(id)),
        ),
      ],
      settings: () =>
        withDecisionDefault(EMPTY_LEAD_DECISION_SETTINGS, "project", "question", "lead"),
    }),
    appendNote: async () => undefined,
    appendNoteOnce: async () => true,
    appendQuestionRecord: async () => undefined,
    respond: async (of, response) => {
      if (rejectNext) {
        rejectNext = false;
        throw new Error("runtime gone");
      }
      await hold;
      responded.push({ ref: of, response });
    },
  };
  const owner = createWorkflowOwner(host);

  await owner.relayQuestions();
  await owner.relayQuestions();

  const to = (id: string) => delivered.filter((entry) => entry.ref.sessionId === id);
  expect(to("wf-1")).toHaveLength(1);
  expect(to("wf-1")[0]!.text).toContain("q1");
  expect(to("wf-1")[0]!.text).toContain("TASK-1.2");
  expect(to("wf-2")).toHaveLength(1);
  expect(to("wf-2")[0]!.text).toContain("q3");
  for (const id of ["d1", "m1", "q9"])
    expect(delivered.some((entry) => entry.text.includes(id))).toBe(false);

  for (const id of ["d1", "m1", "q3", "q9"]) {
    const result = await owner.answerQuestion(ref("wf-1"), id, "Postgres");
    expect(result.answered, id).toBe(false);
  }
  expect(responded).toEqual([]);

  rejectNext = true;
  const rejected = await owner.answerQuestion(ref("wf-1"), "q1", "Postgres");
  expect(rejected.answered).toBe(false);
  expect(rejected).toMatchObject({ reason: expect.stringContaining("runtime gone") });
  expect(responded).toEqual([]);
  expect(dialogs.L1!.map((dialog) => dialog.requestId)).toContain("q1");

  let release!: () => void;
  hold = new Promise<void>((resolve) => (release = resolve));
  const first = owner.answerQuestion(ref("wf-1"), "q1", "Postgres");
  const second = owner.answerQuestion(ref("wf-1"), "q1", "SQLite");
  release();
  const [result, refused] = await Promise.all([first, second]);
  expect(result).toMatchObject({ answered: true, taskId: "TASK-1.2", question: "Which database?" });
  expect(refused.answered).toBe(false);
  expect(refused).toMatchObject({ reason: expect.stringContaining("already has an answer") });
  expect(responded).toEqual([{ ref: ref("L1"), response: { requestId: "q1", value: "Postgres" } }]);
});

test("answer_subtask_question answers through main and records the answer, and refusals record nothing", async () => {
  const records: AnswerMessage[] = [];
  const asked: unknown[] = [];
  let result: AnswerResult = {
    answered: true,
    taskId: "TASK-1.2",
    title: "Second",
    question: "Which database?",
  };
  const tool = createAnswerSubtaskQuestionTool(
    {
      callerOf: () => ref("wf-1"),
      workflowOf: () => null,
      loadBacklog: async () => {
        throw new Error("unused");
      },
      changeWorkflow: async () => ({ saved: false, reason: "unused" }),
      decidesPlanChanges: () => false,
      decisionValues: () => resolvedValues(undefined, { rootWorkspaceId: "" }),
      answerQuestion: async (_caller, input) => {
        asked.push(input);
        return result;
      },
      approve: async () => true,
    },
    (message) => records.push(message),
  );
  expect(tool.description).toContain(
    "a card of a thread under this thread (a subtask lead of the epic workflow this thread runs, a worker or a helper) whose decision type is set to Lead decides for this thread",
  );
  expect(tool.description).toContain(
    "A card with no type of its own has the type Other questions.",
  );
  expect(tool.description).not.toContain("Sub-thread cards");
  expect(tool.description).not.toContain("ask the user with ask_user first");
  const run = async (params: Record<string, unknown>) =>
    (await tool.execute("c", params, undefined, undefined, {} as never)).content
      .map((part) => (part as { text: string }).text)
      .join("\n");
  const good = {
    question_id: "q1",
    answer: "Postgres",
    decided_by: "workflow",
    reason: " The epic\n names Postgres. ",
    cost: "None.",
    impact: "TASK-1.2 uses Postgres.",
  };

  expect(await run({ ...good, reason: " " })).toContain("Nothing was answered");
  expect(await run({ ...good, decided_by: "me" })).toContain("Nothing was answered");
  expect(await run({ ...good, cost: " " })).toContain("Nothing was answered");
  expect(asked).toEqual([]);

  const entry = {
    customType: "pi-gui.decision" as const,
    content: "decision text",
    details: { type: "question" },
  };
  result = { ...(result as Extract<AnswerResult, { answered: true }>), entry: entry as never };
  expect(await run(good)).toBe(
    "The answer went to the lead of TASK-1.2. It is shown in this thread.",
  );
  expect(asked).toEqual([
    {
      questionId: "q1",
      answer: "Postgres",
      decision: {
        decidedBy: "workflow",
        reason: "The epic names Postgres.",
        cost: "None.",
        impact: "TASK-1.2 uses Postgres.",
      },
    },
  ]);
  expect(records).toEqual([
    {
      customType: "pi-gui.decision",
      content: "decision text",
      details: { type: "question", toolCallId: "c" },
    },
  ]);

  result = { answered: true, taskId: "TASK-1.2", title: "Second", question: "Which region?" };
  await run({ question_id: "q2", answer: "eu", decided_by: "user", reason: "The user picked eu." });
  expect(records[1]?.customType).toBe("workflow-answer");
  expect(records[1]?.content).toBe(
    [
      "Answered a question from TASK-1.2 (Second): Which region?",
      "Answer: eu",
      "Decided by: the user",
      "Reason: The user picked eu.",
    ].join("\n"),
  );

  result = { answered: false, reason: "No open question." };
  expect(await run(good)).toBe("No open question.");
  expect(records).toHaveLength(2);
});

test("a lead's card goes to the workflow lead only when the workflow thread lets it decide", async () => {
  let settings = [
    ["design", "lead"],
    ["backlog", "lead"],
    ["question", "ask"],
  ].reduce(
    (current, [type, value]) =>
      withDecisionDefault(current, "project", type as LeadDecisionType, value as "ask" | "lead"),
    EMPTY_LEAD_DECISION_SETTINGS,
  );
  const records = [workflow("W1", "wf-1", [lead("TASK-1.2", 1, "L1")])];
  const dialogs: SessionExtensionDialogRecord[] = [
    {
      kind: "confirm",
      requestId: "d1",
      title: "Approve design: A",
      message: "Design A",
      decisionType: "design",
    },
    { ...ask("q1"), decisionType: "question" },
    { ...ask("o1"), decisionType: "backlog" },
    {
      kind: "select",
      requestId: "m1",
      title: "Mark done",
      options: ["Mark done"],
      decisionType: "done",
    },
    { kind: "confirm", requestId: "x1", title: "Approve design: B", message: "Design B" },
    ask("n1"),
    {
      kind: "select",
      requestId: "g1",
      title: "Allow a forced git command?",
      options: ["Allow once", "Refuse"],
    },
    { kind: "input", requestId: "i1", title: "Name it" },
  ];
  const delivered: { ref: SessionRef; text: string }[] = [];
  const responded: { ref: SessionRef; response: HostUiResponse }[] = [];
  const notes: { ref: SessionRef; customType: string; text: string }[] = [];
  const host: WorkflowOwnerHost = {
    workflows: () => records,
    saveWorkflows: async () => undefined,
    workspacePath: () => undefined,
    isArchived: () => false,
    isArchiving: () => false,
    isRunning: () => false,
    archiveLead: async () => undefined,
    publishWorkflows: () => undefined,
    threadTitle: () => "Epic thread",
    startLead: async () => {
      throw new Error("not expected");
    },
    deliver: async (to, text) => {
      delivered.push({ ref: to, text });
    },
    pendingDialogs: () =>
      dialogs.filter((dialog) => !responded.some((r) => r.response.requestId === dialog.requestId)),
    ...cardRoutingFake({
      workflows: () => records,
      openThreads: () => [ref("L1")],
      workspaces: () => [
        workspace(
          "ws",
          "primary",
          ["wf-1", "L1"].map((id) => session(id)),
        ),
      ],
      settings: () => settings,
    }),
    appendNoteOnce: async () => true,
    appendNote: async (to, note) => {
      notes.push({ ref: to, customType: note.customType, text: note.text });
    },
    appendQuestionRecord: async () => undefined,
    respond: async (of, response) => {
      responded.push({ ref: of, response });
    },
  };
  const owner = createWorkflowOwner(host);
  const state = (): Pick<DesktopAppState, "workflows" | "sessionExtensionUiBySession"> & {
    leadDecisions: typeof settings;
  } => ({
    workflows: [workflowView(records[0]!)],
    sessionExtensionUiBySession: {
      "ws:L1": {
        statuses: [],
        widgets: [],
        notices: [],
        pendingDialogs: host.pendingDialogs(ref("L1")),
      },
    },
    leadDecisions: settings,
  });
  const forUser = () => leadCardsForUser(state(), ref("L1")).map((dialog) => dialog.requestId);

  await owner.relayQuestions();
  await owner.relayQuestions();
  const relayed = (id: string) =>
    delivered.filter((entry) => entry.text.includes(`Question id: ${id}`));
  expect(delivered).toHaveLength(2);
  expect(delivered[0]!.ref).toEqual(ref("wf-1"));
  for (const text of ["d1", "Approve design: A", "Confirm", "Decline"])
    expect(delivered[0]!.text).toContain(text);
  expect(relayed("o1")).toHaveLength(1);
  const waiting = ["q1", "m1", "x1", "n1", "g1", "i1"];
  for (const id of waiting) expect(relayed(id), id).toHaveLength(0);
  expect(forUser()).toEqual(waiting);

  for (const id of waiting)
    expect((await owner.answerQuestion(ref("wf-1"), id, "Confirm")).answered, id).toBe(false);
  const own = {
    decidedBy: "workflow" as const,
    reason: "It matches the epic.",
    impact: "It starts.",
  };
  expect(
    (await owner.answerQuestion(ref("wf-1"), "d1", "Confirm", { ...own, cost: " " })).answered,
  ).toBe(false);
  expect(responded).toEqual([]);

  const answered = await owner.answerQuestion(ref("wf-1"), "d1", "Confirm", {
    ...own,
    cost: "None.",
  });
  expect(answered).toMatchObject({ answered: true, taskId: "TASK-1.2" });
  expect(responded).toEqual([{ ref: ref("L1"), response: { requestId: "d1", confirmed: true } }]);
  expect(notes).toHaveLength(1);
  expect(notes[0]!.customType).toBe("pi-gui.decision");
  expect(notes[0]!.text).toContain("Decided by the workflow lead");

  settings = withDecisionDefault(settings, "project", "design", "ask");
  dialogs.push({
    kind: "confirm",
    requestId: "d2",
    title: "Approve design: C",
    message: "Design C",
    decisionType: "design",
  });
  await owner.relayQuestions();
  expect(delivered).toHaveLength(2);
  expect(forUser()).toContain("d2");

  settings = withDecisionDefault(settings, "project", "question", "lead");
  await owner.relayQuestions();
  await owner.relayQuestions();
  for (const id of ["q1", "n1", "x1", "g1"]) expect(relayed(id), id).toHaveLength(1);
  expect(delivered).toHaveLength(6);
  expect(relayed("x1")[0]!.text).toContain("Answers: Confirm | Decline");
  expect(relayed("g1")[0]!.text).toContain("Options: Allow once | Refuse");
  expect(relayed("g1")[0]!.text).toContain("shows this card. Its lead waits for the answer.");
  expect(relayed("g1")[0]!.text).not.toContain("ask_user");
  expect(relayed("q1")[0]!.text).toContain("asks this with ask_user");
  expect(relayed("q1")[0]!.text).toContain(
    "Answer it with answer_subtask_question, decided_by workflow, with a reason, a cost and an impact. The answer can be one of the options or your own text.",
  );
  expect(relayed("q1")[0]!.text).not.toContain("ask the user");
  expect(forUser()).toEqual(["m1", "i1", "d2"]);
  expect((await owner.answerQuestion(ref("wf-1"), "i1", "x")).answered).toBe(false);

  const question = await owner.answerQuestion(ref("wf-1"), "q1", "Postgres", {
    ...own,
    cost: "None.",
  });
  expect(question).toMatchObject({
    answered: true,
    entry: { details: { type: "question", label: "Other questions" } },
  });
  expect(responded.at(-1)).toEqual({
    ref: ref("L1"),
    response: { requestId: "q1", value: "Postgres" },
  });
  expect(
    (await owner.answerQuestion(ref("wf-1"), "q1", "SQLite", { ...own, cost: "None." })).answered,
  ).toBe(false);
  const untyped = await owner.answerQuestion(ref("wf-1"), "x1", "Confirm", {
    ...own,
    cost: "None.",
  });
  expect(untyped).toMatchObject({
    answered: true,
    entry: { details: { type: "question", decidedBy: "workflow-lead" } },
  });
  expect(responded.at(-1)).toEqual({
    ref: ref("L1"),
    response: { requestId: "x1", confirmed: true },
  });
});

test("a lead question still pending after its outcome is not recorded again", async () => {
  const workflows = [workflow("W1", "wf-1", [lead("TASK-1.2", 1, "L1")])];
  const confirm = (requestId: string, title: string): SessionExtensionDialogRecord => ({
    kind: "confirm",
    requestId,
    title,
    message: "m",
  });
  let held: SessionExtensionDialogRecord[] = [confirm("first", "First")];
  const writes: [string, string, string][] = [];
  const host: WorkflowOwnerHost = {
    workflows: () => workflows,
    saveWorkflows: async () => undefined,
    workspacePath: () => undefined,
    isArchived: () => false,
    isArchiving: () => false,
    isRunning: () => false,
    archiveLead: async () => undefined,
    publishWorkflows: () => undefined,
    threadTitle: () => "Epic thread",
    startLead: async () => {
      throw new Error("not expected");
    },
    deliver: async () => undefined,
    pendingDialogs: () => held,
    ...cardRoutingFake({
      workflows: () => workflows,
      openThreads: () => [ref("L1")],
      workspaces: () => [
        workspace(
          "ws",
          "primary",
          ["wf-1", "L1"].map((id) => session(id)),
        ),
      ],
    }),
    appendNote: async () => undefined,
    appendNoteOnce: async () => true,
    appendQuestionRecord: async (to, write) => {
      writes.push([
        to.sessionId,
        write.requestId,
        "outcome" in write ? write.outcome.type : "asked",
      ]);
    },
    respond: async () => undefined,
  };
  const owner = createWorkflowOwner(host);

  await owner.mirrorQuestions();
  await owner.mirrorOutcome("first", { type: "closed" });
  held = [confirm("first", "First"), confirm("second", "Second")];
  await owner.mirrorQuestions();

  expect(writes).toEqual([
    ["wf-1", "first", "asked"],
    ["wf-1", "first", "closed"],
    ["wf-1", "second", "asked"],
  ]);
});

test("a lead question's outcome is recorded once", async () => {
  const workflows = [workflow("W1", "wf-1", [lead("TASK-1.2", 1, "L1")])];
  const held: SessionExtensionDialogRecord[] = [
    { kind: "confirm", requestId: "first", title: "First", message: "m" },
    { kind: "confirm", requestId: "second", title: "Second", message: "m" },
  ];
  const writes: [string, string, string][] = [];
  const host: WorkflowOwnerHost = {
    workflows: () => workflows,
    saveWorkflows: async () => undefined,
    workspacePath: () => undefined,
    isArchived: () => false,
    isArchiving: () => false,
    isRunning: () => false,
    archiveLead: async () => undefined,
    publishWorkflows: () => undefined,
    threadTitle: () => "Epic thread",
    startLead: async () => {
      throw new Error("not expected");
    },
    deliver: async () => undefined,
    pendingDialogs: () => held,
    ...cardRoutingFake({
      workflows: () => workflows,
      openThreads: () => [ref("L1")],
      workspaces: () => [
        workspace(
          "ws",
          "primary",
          ["wf-1", "L1"].map((id) => session(id)),
        ),
      ],
    }),
    appendNote: async () => undefined,
    appendNoteOnce: async () => true,
    appendQuestionRecord: async (to, write) => {
      writes.push([
        to.sessionId,
        write.requestId,
        "outcome" in write ? write.outcome.type : "asked",
      ]);
    },
    respond: async () => undefined,
  };
  const owner = createWorkflowOwner(host);

  await owner.mirrorQuestions();
  await Promise.all([
    owner.mirrorOutcome("first", { type: "closed" }),
    owner.mirrorOutcome("first", { type: "closed" }),
    owner.mirrorOutcome("first", { type: "closed" }),
  ]);
  await owner.mirrorOutcome("second", { type: "closed" });

  expect(writes).toEqual([
    ["wf-1", "first", "asked"],
    ["wf-1", "second", "asked"],
    ["wf-1", "first", "closed"],
    ["wf-1", "second", "closed"],
  ]);
});

test("a lead's card shown again after a launch is not sent or recorded again", async () => {
  const workflows = [workflow("W1", "wf-1", [lead("TASK-1.2", 1, "L1")])];
  const held: SessionExtensionDialogRecord[] = [
    { ...ask("q1"), restored: true },
    {
      kind: "confirm",
      requestId: "d1",
      title: "Approve design: A",
      message: "Design A",
      decisionType: "design",
      restored: true,
    },
  ];
  const delivered: string[] = [];
  const writes: [string, string, string][] = [];
  const responded: { ref: SessionRef; response: HostUiResponse }[] = [];
  const host: WorkflowOwnerHost = {
    workflows: () => workflows,
    saveWorkflows: async () => undefined,
    workspacePath: () => undefined,
    isArchived: () => false,
    isArchiving: () => false,
    isRunning: () => false,
    archiveLead: async () => undefined,
    publishWorkflows: () => undefined,
    threadTitle: () => "Epic thread",
    startLead: async () => {
      throw new Error("not expected");
    },
    deliver: async (_to, text) => {
      delivered.push(text);
    },
    pendingDialogs: (of) => (of.sessionId === "L1" ? held : []),
    ...cardRoutingFake({
      workflows: () => workflows,
      openThreads: () => [ref("L1")],
      workspaces: () => [
        workspace(
          "ws",
          "primary",
          ["wf-1", "L1"].map((id) => session(id)),
        ),
      ],
      settings: () =>
        withDecisionDefault(EMPTY_LEAD_DECISION_SETTINGS, "project", "question", "lead"),
    }),
    appendNote: async () => undefined,
    appendNoteOnce: async () => true,
    appendQuestionRecord: async (to, write) => {
      writes.push([
        to.sessionId,
        write.requestId,
        "outcome" in write
          ? write.outcome.type === "picked"
            ? write.outcome.option
            : "closed"
          : "asked",
      ]);
    },
    respond: async (of, response) => {
      responded.push({ ref: of, response });
    },
  };
  const owner = createWorkflowOwner(host);

  await owner.relayQuestions();
  await owner.mirrorQuestions();
  await owner.relayQuestions();
  await owner.mirrorQuestions();
  expect(delivered).toEqual([]);
  expect(writes).toEqual([]);

  const answered = await owner.answerQuestion(ref("wf-1"), "q1", "Postgres");
  expect(answered.answered).toBe(true);
  expect(responded).toEqual([{ ref: ref("L1"), response: { requestId: "q1", value: "Postgres" } }]);

  await owner.mirrorOutcome("d1", { type: "picked", option: "Confirm" });
  expect(writes).toEqual([["wf-1", "d1", "Confirm"]]);
});
