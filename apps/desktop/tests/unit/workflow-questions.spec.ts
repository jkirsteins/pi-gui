import { expect, test } from "@playwright/test";
import type { HostUiResponse, SessionRef } from "@pi-gui/session-driver";
import type { SessionExtensionDialogRecord } from "../../contracts/desktop-state";
import type { WorkflowNode, WorkflowRecord } from "../../contracts/workflows";
import {
  createWorkflowOwner,
  type AnswerResult,
  type PutResult,
  type UserQuestion,
  type WorkflowOwnerHost,
} from "../../electron/workflows/app-store-workflows";
import {
  createAnswerSubtaskQuestionTool,
  createPutSubtaskQuestionToUserTool,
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

test("every card of the workflow's own leads is relayed, once each, and answered as its type allows", async () => {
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
  const sent = (thread: string, id: string) =>
    to(thread).filter((entry) => entry.text.includes(`Question id: ${id}`));
  expect(to("wf-1")).toHaveLength(3);
  expect(sent("wf-1", "q1")[0]!.text).toContain("TASK-1.2");
  expect(sent("wf-1", "q1")[0]!.text).toContain(
    "Other questions is set to Lead decides for this thread, so you decide.",
  );
  expect(sent("wf-1", "d1")[0]!.text).toContain(
    "Design and plan approval is set to Ask me for this thread, so the user decides and you do not. Put it to the user with put_subtask_question_to_user and this question id. Do not copy the card:",
  );
  expect(sent("wf-1", "m1")[0]!.text).toContain("TASK-1.3");
  expect(sent("wf-1", "m1")[0]!.text).toContain("Merge is set to Ask me for this thread");
  expect(to("wf-2")).toHaveLength(1);
  expect(to("wf-2")[0]!.text).toContain("q3");
  expect(delivered.some((entry) => entry.text.includes("q9"))).toBe(false);

  for (const id of ["d1", "m1", "q3", "q9"]) {
    const result = await owner.answerQuestion(ref("wf-1"), id, "Confirm");
    expect(result.answered, id).toBe(false);
  }
  expect(await owner.answerQuestion(ref("wf-1"), "d1", "Confirm")).toMatchObject({
    reason: expect.stringContaining(
      "Design and plan approval is set to Ask me for this thread, so the user decides. Put the question to the user with put_subtask_question_to_user first.",
    ),
  });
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
  expect(responded).toEqual([
    { ref: ref("L1"), response: { requestId: "q1", value: "Postgres", byAgent: true } },
  ]);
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
      putQuestion: () => ({ put: false, reason: "unused" }),
      approve: async () => true,
    },
    (message) => records.push(message),
  );
  expect(tool.description).toContain(
    "a card of a thread under this thread (a subtask lead of the epic workflow this thread runs, a worker or a helper). Use it when the card's decision type is set to Lead decides for this thread",
  );
  expect(tool.description).toContain(
    "A card with no type of its own has the type Other questions.",
  );
  expect(tool.description).toContain(
    "When the type is set to Ask me, the user decides: put the question to them with put_subtask_question_to_user.",
  );
  expect(tool.description).not.toContain("ask_user");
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

test("the put tool shows the lead's own card with the answers to pass on, and returns at once", async () => {
  const puts: unknown[] = [];
  const shown: { title: string; options: string[]; opts: unknown }[] = [];
  let put: PutResult = {
    put: true,
    title: "Which database do we keep?\n\nBody",
    labels: ["Keep Postgres (recommended)", "Move to SQLite"],
    decisionType: "question",
    where: "subtask TASK-1.2 (Second)",
    subtask: { taskId: "TASK-1.2", title: "Second" },
    from: "Implementer",
    aboutThread: ["ws", "I"],
    passOn: { card: "q1", answers: ["Postgres", "SQLite"] },
  };
  const tool = createPutSubtaskQuestionToUserTool(
    {
      callerOf: () => ref("wf-1"),
      workflowOf: () => null,
      loadBacklog: async () => {
        throw new Error("unused");
      },
      changeWorkflow: async () => ({ saved: false, reason: "unused" }),
      decidesPlanChanges: () => false,
      decisionValues: () => resolvedValues(undefined, { rootWorkspaceId: "" }),
      answerQuestion: async () => ({ answered: false, reason: "unused" }),
      putQuestion: (_caller, input) => {
        puts.push(input);
        return put;
      },
      approve: async () => true,
    },
    { emit: () => {}, on: () => () => {} },
  );
  for (const text of [
    "as your own card in your own words",
    "Use it for every card whose decision type is set to Ask me for this thread: the user decides it and you do not.",
    "The call returns at once and the card stays open.",
    "When the user picks an option, pi-gui sends that option's answer to the asking thread",
  ])
    expect(tool.description).toContain(text);
  const ctx = {
    hasUI: true,
    ui: {
      // The card never closes here: the call must not wait for it.
      select: (title: string, options: string[], opts: unknown) => {
        shown.push({ title, options, opts });
        return new Promise<string | undefined>(() => undefined);
      },
    },
  };
  const run = async (params: Record<string, unknown>, context: unknown = ctx) =>
    (await tool.execute("c", params, undefined, undefined, context as never)).content
      .map((part) => (part as { text: string }).text)
      .join("\n");
  const good = {
    question_id: "q1",
    question: "Which database do we keep?",
    context: "Body",
    options: [
      { label: "Keep Postgres (recommended)", answer: "Postgres" },
      { label: " Move to SQLite ", answer: "SQLite" },
    ],
  };

  expect(await run({ ...good, question_id: " " })).toContain("Nothing was shown");
  expect(await run(good, { hasUI: false })).toContain("Nothing was shown");
  expect(puts).toEqual([]);

  expect(await run(good)).toBe(
    "The card is open for the user. It is about subtask TASK-1.2 (Second). Do not wait for the answer: pi-gui sends the user's pick to that thread by itself and records it here. Go on with other work or end your turn.",
  );
  expect(puts).toEqual([
    {
      questionId: "q1",
      question: "Which database do we keep?",
      context: "Body",
      options: [
        { label: "Keep Postgres (recommended)", answer: "Postgres" },
        { label: "Move to SQLite", answer: "SQLite" },
      ],
    },
  ]);
  expect(shown).toEqual([
    {
      title: "Which database do we keep?\n\nBody",
      options: ["Keep Postgres (recommended)", "Move to SQLite"],
      opts: {
        askUser: true,
        decisionType: "question",
        subtask: { taskId: "TASK-1.2", title: "Second" },
        from: "Implementer",
        aboutThread: ["ws", "I"],
        passOn: { card: "q1", answers: ["Postgres", "SQLite"] },
      },
    },
  ]);

  await run({ ...good, ask_reason: " It is  a matter of taste. " });
  expect(puts[1]).toMatchObject({ askReason: "It is  a matter of taste." });

  put = { put: false, reason: "No open card. Nothing was shown." };
  expect(await run(good)).toBe("No open card. Nothing was shown.");
  expect(shown).toHaveLength(2);
});

test("every choice and confirmation of a lead goes to the workflow lead, which decides only the types set to Lead decides", async () => {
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
  /** The cards the workflow thread shows for the user, as the put tool opened them. */
  let own: SessionExtensionDialogRecord[] = [];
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
    pendingDialogs: (of) =>
      of.sessionId === "wf-1"
        ? own
        : dialogs.filter(
            (dialog) => !responded.some((r) => r.response.requestId === dialog.requestId),
          ),
    ...cardRoutingFake({
      workflows: () => records,
      openThreads: () => [ref("L1"), ref("wf-1")],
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
  const wf = ref("wf-1");

  await owner.relayQuestions();
  await owner.relayQuestions();
  const relayed = (id: string) =>
    delivered.filter((entry) => entry.text.includes(`Question id: ${id}`));
  expect(delivered).toHaveLength(7);
  expect(delivered.every((entry) => entry.ref.sessionId === "wf-1")).toBe(true);
  const userDecides = ["q1", "m1", "x1", "n1", "g1"];
  for (const id of ["d1", "o1", ...userDecides]) expect(relayed(id), id).toHaveLength(1);
  expect(relayed("i1")).toHaveLength(0);
  for (const text of ["Approve design: A", "Answers: Confirm | Decline"])
    expect(relayed("d1")[0]!.text).toContain(text);
  expect(relayed("d1")[0]!.text).toContain(
    "Design and plan approval is set to Lead decides for this thread, so you decide. Answer it with answer_subtask_question, decided_by workflow, with a reason, a cost and an impact. The answer is Confirm or Decline.",
  );
  expect(relayed("o1")[0]!.text).toContain(
    "Only when the answer is the user's own to give, put it to them with put_subtask_question_to_user and ask_reason.",
  );
  expect(relayed("g1")[0]!.text).toContain("Options: Allow once | Refuse");
  expect(relayed("g1")[0]!.text).toContain("shows this card. Its lead waits for the answer.");
  expect(relayed("q1")[0]!.text).toContain("asks this with ask_user");
  for (const id of userDecides) {
    expect(relayed(id)[0]!.text, id).toContain("so the user decides and you do not.");
    expect(relayed(id)[0]!.text, id).not.toContain("decided_by workflow");
  }
  expect(relayed("m1")[0]!.text).toContain("Done is set to Ask me for this thread");
  // The board still counts the cards the user decides, and the text prompt.
  expect(forUser()).toEqual([...userDecides, "i1"]);

  const mine = {
    decidedBy: "workflow" as const,
    reason: "It matches the epic.",
    cost: "None.",
    impact: "It starts.",
  };
  const fromUser = { decidedBy: "user" as const, reason: "The user said so." };
  for (const id of [...userDecides, "i1"]) {
    expect((await owner.answerQuestion(wf, id, "Confirm")).answered, id).toBe(false);
    expect((await owner.answerQuestion(wf, id, "Confirm", mine)).answered, id).toBe(false);
    expect((await owner.answerQuestion(wf, id, "Confirm", fromUser)).answered, id).toBe(false);
  }
  expect(await owner.answerQuestion(wf, "q1", "Postgres", mine)).toMatchObject({
    reason:
      "Other questions is set to Ask me for this thread, so the user decides. Put the question to the user with put_subtask_question_to_user first. Nothing was answered.",
  });
  expect((await owner.answerQuestion(wf, "d1", "Confirm", { ...mine, cost: " " })).answered).toBe(
    false,
  );
  expect(responded).toEqual([]);

  const answered = await owner.answerQuestion(wf, "d1", "Confirm", mine);
  expect(answered).toMatchObject({ answered: true, taskId: "TASK-1.2" });
  expect(responded).toEqual([{ ref: ref("L1"), response: { requestId: "d1", confirmed: true } }]);
  expect(notes).toHaveLength(1);
  expect(notes[0]!.customType).toBe("pi-gui.decision");
  expect(notes[0]!.text).toContain("Decided by the workflow lead");

  // The workflow lead puts a card of an Ask me type to the user in its own words.
  const card = {
    questionId: "q1",
    question: " Which database\n do we keep? ",
    context: " Postgres is what the epic names. ",
    options: [
      { label: "Keep Postgres (recommended)", answer: "Postgres" },
      { label: "Move to SQLite", answer: "SQLite. Remove the Postgres code." },
    ],
  };
  const refusedPut = async (input: UserQuestion, text: string) => {
    const result = await owner.putQuestion(wf, input);
    expect(result, text).toMatchObject({ put: false, reason: expect.stringContaining(text) });
    expect((result as { reason: string }).reason).toContain("Nothing was shown.");
  };
  await refusedPut({ ...card, questionId: "nope" }, "No open card sent to this thread has the id");
  await refusedPut({ ...card, questionId: "i1" }, "The user sees this card in this thread already");
  await refusedPut({ ...card, options: [card.options[0]!] }, "Give 2 to 4 options.");
  await refusedPut(
    { ...card, options: [card.options[0]!, { label: "Other", answer: " " }] },
    "Every option needs a label and an answer.",
  );
  await refusedPut(
    {
      ...card,
      options: [card.options[0]!, { ...card.options[1]!, label: "keep postgres (RECOMMENDED)" }],
    },
    "Two options have the same label.",
  );
  await refusedPut({ ...card, context: " " }, "Give the question and the context.");
  await refusedPut(
    { ...card, questionId: "x1" },
    'This is a confirmation card. The answer of each option is "Confirm" or "Decline".',
  );
  await refusedPut(
    { ...card, questionId: "o1" },
    "Backlog and out-of-scope findings is set to Lead decides for this thread, so you decide: answer with answer_subtask_question, decided_by workflow. Only when the answer is the user's own to give, call this tool again with ask_reason.",
  );

  const put = owner.putQuestion(wf, card);
  expect(put).toEqual({
    put: true,
    title: [
      "Which database do we keep?",
      "Postgres is what the epic names.",
      "---",
      'Asked for subtask TASK-1.2 (Title TASK-1.2) of the epic workflow for EPIC-W1. Its own question: "Which database?"',
      [
        "Your pick sends this answer there:",
        '- Keep Postgres (recommended): "Postgres"',
        '- Move to SQLite: "SQLite. Remove the Postgres code."',
      ].join("\n"),
    ].join("\n\n"),
    labels: ["Keep Postgres (recommended)", "Move to SQLite"],
    decisionType: "question",
    where: "subtask TASK-1.2 (Title TASK-1.2) of the epic workflow for EPIC-W1",
    subtask: { taskId: "TASK-1.2", title: "Title TASK-1.2" },
    aboutThread: ["ws", "L1"],
    passOn: { card: "q1", answers: ["Postgres", "SQLite. Remove the Postgres code."] },
  });
  // The app shows the card in the workflow thread. A pick on it goes on to the lead's card.
  type Shown = Extract<SessionExtensionDialogRecord, { kind: "select" }> & {
    passOn: { card: string; answers: readonly string[] };
  };
  const show = (result: PutResult): Shown => {
    if (!result.put) throw new Error(result.reason);
    const shown: Shown = {
      kind: "select",
      requestId: `own-${result.passOn.card}`,
      title: result.title,
      options: [...result.labels],
      passOn: result.passOn,
    };
    own = [...own, shown];
    return shown;
  };
  /** The user answers the card, or closes it with no pick, as the app's answer path does. */
  const settle = async (shown: Shown, pick?: string) => {
    own = own.filter((entry) => entry.requestId !== shown.requestId);
    await owner.settleUserCard(wf, shown, pick);
  };
  const q1 = show(put);
  expect(q1.passOn).toEqual({
    card: "q1",
    answers: ["Postgres", "SQLite. Remove the Postgres code."],
  });
  await refusedPut(card, "Your card about this question is still open.");
  expect(await owner.answerQuestion(wf, "q1", "SQLite", fromUser)).toMatchObject({
    answered: false,
    reason: expect.stringContaining("Your card about this question is still open"),
  });
  await settle(q1, "Move to SQLite");
  expect(responded.at(-1)).toEqual({
    ref: ref("L1"),
    response: { requestId: "q1", value: "SQLite. Remove the Postgres code." },
  });
  expect(notes.slice(-2)).toMatchObject([
    {
      ref: ref("L1"),
      customType: "workflow-answer",
      text: "Decided by the user, passed on by the workflow thread: SQLite. Remove the Postgres code.",
    },
    {
      ref: wf,
      customType: "workflow-answer",
      text: [
        "Answered a question from TASK-1.2 (Title TASK-1.2): Which database?",
        "Answer: SQLite. Remove the Postgres code.",
        "Decided by: the user",
        "Reason: The user picked it on your card.",
      ].join("\n"),
    },
  ]);

  // A reply in text closes the card with no pick: the lead is told, and may then pass it on.
  const before = delivered.length;
  const n1 = show(owner.putQuestion(wf, { ...card, questionId: "n1" }));
  await settle(n1);
  expect(delivered).toHaveLength(before + 1);
  expect(delivered.at(-1)).toMatchObject({
    ref: wf,
    text: expect.stringContaining(
      "The user closed your card about question n1 without a pick. When they replied in text, their message is in this thread: answer what they asked from what you know.",
    ),
  });
  expect((await owner.answerQuestion(wf, "n1", "MySQL", mine)).answered).toBe(false);
  expect(await owner.answerQuestion(wf, "n1", "MySQL", fromUser)).toMatchObject({ answered: true });
  expect(responded.at(-1)).toEqual({
    ref: ref("L1"),
    response: { requestId: "n1", value: "MySQL" },
  });

  // A confirmation takes Confirm or Decline, and a Lead decides type needs a reason to ask.
  const x1 = show(
    owner.putQuestion(wf, {
      ...card,
      questionId: "x1",
      options: [
        { label: "Approve (recommended)", answer: "Confirm" },
        { label: "Send it back", answer: "Decline" },
      ],
    }),
  );
  await settle(x1, "Send it back");
  expect(responded.at(-1)).toEqual({
    ref: ref("L1"),
    response: { requestId: "x1", confirmed: false },
  });
  const reasoned = owner.putQuestion(wf, {
    ...card,
    questionId: "o1",
    askReason: " The user said\n they want to pick. ",
  });
  expect(reasoned).toMatchObject({
    put: true,
    title: expect.stringContaining(
      "**Why you are asked:** The user said they want to pick. (Backlog and out-of-scope findings is set to Lead decides.)\n\nPostgres is what the epic names.",
    ),
  });

  // A card whose own card closed elsewhere is taken down, and nobody is told. One shown again
  // after a restart stays: the card it is about may come back after it.
  const g1 = show(owner.putQuestion(wf, { ...card, questionId: "g1" }));
  const gone: Shown = { ...g1, requestId: "own-gone", passOn: { ...g1.passOn, card: "gone" } };
  own = [...own, { ...gone, restored: true }];
  await owner.closeStaleUserCards();
  expect(responded.filter((entry) => entry.ref.sessionId === "wf-1")).toEqual([]);
  responded.push({ ref: ref("L1"), response: { requestId: "g1", value: "Refuse" } });
  const told = delivered.length;
  await owner.closeStaleUserCards();
  expect(responded.filter((entry) => entry.ref.sessionId === "wf-1")).toEqual([
    { ref: wf, response: { requestId: "own-g1", cancelled: true } },
  ]);
  // The app's answer path settles the card it closed: that tells nobody.
  await settle(g1);
  expect(delivered).toHaveLength(told);

  // A new card of a type moved to Ask me is sent once, with the Ask me rule.
  settings = withDecisionDefault(settings, "project", "design", "ask");
  dialogs.push({
    kind: "confirm",
    requestId: "d2",
    title: "Approve design: C",
    message: "Design C",
    decisionType: "design",
  });
  await owner.relayQuestions();
  await owner.relayQuestions();
  expect(relayed("d2")).toHaveLength(1);
  expect(relayed("d2")[0]!.text).toContain("Design and plan approval is set to Ask me");
  expect(forUser()).toEqual(["m1", "i1", "d2"]);
});

test("a lead's card shown again after a launch is sent only when its entry point shows no card about it", async () => {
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
  // The workflow lead's own card about d1, which it wrote before the app stopped.
  const own: SessionExtensionDialogRecord = {
    kind: "select",
    requestId: "own-d1",
    title: "Is design A what we want?",
    options: ["Approve (recommended)", "Send it back"],
    passOn: { card: "d1", answers: ["Confirm", "Decline"] },
    restored: true,
  };
  const delivered: string[] = [];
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
    pendingDialogs: (of) =>
      (of.sessionId === "L1" ? held : [own]).filter(
        (dialog) => !responded.some((entry) => entry.response.requestId === dialog.requestId),
      ),
    ...cardRoutingFake({
      workflows: () => workflows,
      openThreads: () => [ref("L1"), ref("wf-1")],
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
    respond: async (of, response) => {
      responded.push({ ref: of, response });
    },
  };
  const owner = createWorkflowOwner(host);

  // Until every card is back, none is sent: the lead's own card may come back later.
  await owner.relayQuestions();
  await owner.relayQuestions();
  expect(delivered).toEqual([]);

  await owner.restoredCardsShown();
  await owner.relayQuestions();
  expect(delivered).toHaveLength(1);
  expect(delivered[0]).toContain("Question id: q1");
  // A card shown again is never closed as stale.
  await owner.closeStaleUserCards();
  expect(responded).toEqual([]);

  const answered = await owner.answerQuestion(ref("wf-1"), "q1", "Postgres");
  expect(answered.answered).toBe(true);
  expect(responded).toEqual([
    { ref: ref("L1"), response: { requestId: "q1", value: "Postgres", byAgent: true } },
  ]);

  // The user's pick on the card shown again goes on to the lead's card, with no message.
  await owner.settleUserCard(
    ref("wf-1"),
    own as Extract<typeof own, { kind: "select" }> & {
      passOn: { card: string; answers: string[] };
    },
    "Approve (recommended)",
  );
  expect(responded.at(-1)).toEqual({
    ref: ref("L1"),
    response: { requestId: "d1", confirmed: true },
  });
  expect(delivered).toHaveLength(1);
});

test("an answer counts as the user's only after the user answered or closed a card about it", async () => {
  const settings = withDecisionDefault(EMPTY_LEAD_DECISION_SETTINGS, "project", "merge", "lead");
  const records = [workflow("W1", "wf-1", [lead("TASK-1.2", 1, "L1")])];
  const merge = (requestId: string): SessionExtensionDialogRecord => ({
    kind: "select",
    requestId,
    title: "PR #21 is ready. Merge it?",
    options: ["Merge, keep open", "Not yet"],
    decisionType: "merge",
  });
  const dialogs = ["m1", "m2", "m3", "m4"].map(merge);
  let own: SessionExtensionDialogRecord[] = [];
  const delivered: string[] = [];
  const responded: HostUiResponse[] = [];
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
    deliver: async (_to, text) => {
      delivered.push(text);
    },
    pendingDialogs: (of) => (of.sessionId === "wf-1" ? own : dialogs),
    ...cardRoutingFake({
      workflows: () => records,
      openThreads: () => [ref("L1"), ref("wf-1")],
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
    appendNote: async () => undefined,
    respond: async (_of, response) => {
      responded.push(response);
    },
  };
  const owner = createWorkflowOwner(host);
  const wf = ref("wf-1");
  const put = (questionId: string) => {
    const result = owner.putQuestion(wf, {
      questionId,
      question: "Merge it?",
      context: "The pull request is ready.",
      askReason: "The user wants to see this one.",
      options: [
        { label: "Merge (recommended)", answer: "Merge, keep open" },
        { label: "Not yet", answer: "Not yet" },
      ],
    });
    if (!result.put) throw new Error(result.reason);
    const shown = {
      kind: "select" as const,
      requestId: `own-${questionId}`,
      title: result.title,
      options: [...result.labels],
      passOn: result.passOn,
    };
    own = [shown];
    return async (pick?: string) => {
      own = [];
      await owner.settleUserCard(wf, shown, pick);
    };
  };
  const passOn = async (questionId: string, decidedBy: "user" | "workflow") =>
    expect(
      await owner.answerQuestion(wf, questionId, "Merge, keep open", {
        decidedBy,
        reason: "Ready.",
        cost: "None.",
        impact: "It merges.",
      }),
    ).toMatchObject({ answered: true });
  const answer = { value: "Merge, keep open" };

  await passOn("m1", "user");
  expect(responded.at(-1)).toEqual({ requestId: "m1", ...answer, byAgent: true });

  await put("m2")();
  expect(delivered.at(-1)).toContain(
    "When their reply means one of the answers the card takes, give that answer exactly as the card writes it. Otherwise give their words.",
  );
  await passOn("m2", "user");
  expect(responded.at(-1)).toEqual({ requestId: "m2", ...answer });

  await put("m3")("Merge (recommended)");
  expect(responded.at(-1)).toEqual({ requestId: "m3", ...answer });

  await put("m4")();
  await passOn("m4", "workflow");
  expect(responded.at(-1)).toEqual({ requestId: "m4", ...answer, byAgent: true });
});

test("the put tool returns the refusal while a typed reply is not answered", async () => {
  let refusal: string | undefined = "OWED.";
  const puts: unknown[] = [];
  const shown: string[] = [];
  const tool = createPutSubtaskQuestionToUserTool(
    {
      callerOf: () => ref("wf-1"),
      putQuestion: (_caller: unknown, input: unknown) => {
        puts.push(input);
        return {
          put: true,
          title: "T",
          labels: ["A", "B"],
          decisionType: "question",
          where: "x",
          aboutThread: ["ws", "I"],
          passOn: { card: "q1", answers: ["a", "b"] },
        };
      },
    } as never,
    {
      on: () => () => undefined,
      emit: (channel: string, data: unknown) => {
        if (channel === "pi-gui:reply-owed") (data as { refusal?: string }).refusal = refusal;
      },
    },
  );
  const ctx = {
    hasUI: true,
    ui: {
      select: (title: string) => {
        shown.push(title);
        return new Promise(() => undefined);
      },
    },
  };
  const run = async () =>
    (
      await tool.execute(
        "c",
        {
          question_id: "q1",
          question: "Q",
          context: "C",
          options: [
            { label: "A", answer: "a" },
            { label: "B", answer: "b" },
          ],
        },
        undefined,
        undefined,
        ctx as never,
      )
    ).content
      .map((part) => (part as { text: string }).text)
      .join("");
  expect(await run()).toBe("OWED.");
  expect(puts).toEqual([]);
  expect(shown).toEqual([]);
  refusal = undefined;
  expect(await run()).toContain("The card is open for the user.");
  expect(puts).toHaveLength(1);
  expect(shown).toEqual(["T"]);
});
