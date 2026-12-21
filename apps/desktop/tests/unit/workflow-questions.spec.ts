import { expect, test } from "@playwright/test";
import type { HostUiResponse, QuestionRecordOutcome, SessionRef } from "@pi-gui/session-driver";
import type { SessionExtensionDialogRecord } from "../../contracts/desktop-state";
import type { WorkflowNode, WorkflowRecord } from "../../contracts/workflows";
import {
  createWorkflowOwner,
  type AnswerResult,
  type WorkflowOwnerHost,
} from "../../electron/workflows/app-store-workflows";
import { createAnswerSubtaskQuestionTool } from "../../electron/workflows/workflow-runtime";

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
      { kind: "confirm", requestId: "d1", title: "Approve design: A", message: "Design A" },
    ],
    L2: [
      {
        kind: "select",
        requestId: "m1",
        title: "PR #7 is ready. Merge it?",
        options: ["Merge", "Not yet"],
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
  const records: string[] = [];
  const asked: { questionId: string; answer: string }[] = [];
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
      answerQuestion: async (_caller, input) => {
        asked.push(input);
        return result;
      },
      approve: async () => true,
    },
    (text) => records.push(text),
  );
  const run = async (params: Record<string, unknown>) =>
    (await tool.execute("c", params, undefined, undefined, {} as never)).content
      .map((part) => (part as { text: string }).text)
      .join("\n");
  const good = {
    question_id: "q1",
    answer: "Postgres",
    decided_by: "workflow",
    reason: " The epic\n names Postgres. ",
  };

  expect(await run({ ...good, reason: " " })).toContain("Nothing was answered");
  expect(await run({ ...good, decided_by: "me" })).toContain("Nothing was answered");
  expect(asked).toEqual([]);

  expect(await run(good)).toBe(
    "The answer went to the lead of TASK-1.2. It is shown in this thread.",
  );
  expect(asked).toEqual([{ questionId: "q1", answer: "Postgres" }]);
  expect(records).toEqual([
    [
      "Answered a question from TASK-1.2 (Second): Which database?",
      "Answer: Postgres",
      "Decided by: the workflow agent",
      "Reason: The epic names Postgres.",
    ].join("\n"),
  ]);

  result = { answered: false, reason: "No open question." };
  expect(await run(good)).toBe("No open question.");
  expect(records).toHaveLength(1);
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

  await owner.mirrorLeadQuestions();
  await owner.mirrorLeadOutcome(ref("L1"), "first", { type: "closed" });
  held = [confirm("first", "First"), confirm("second", "Second")];
  await owner.mirrorLeadQuestions();

  expect(writes).toEqual([
    ["wf-1", "first", "asked"],
    ["wf-1", "first", "closed"],
    ["wf-1", "second", "asked"],
  ]);
});

test("two answered lead questions are each recorded once", async () => {
  const workflows = [workflow("W1", "wf-1", [lead("TASK-1.2", 1, "L1")])];
  const confirm = (requestId: string): SessionExtensionDialogRecord => ({
    kind: "confirm",
    requestId,
    title: `Card ${requestId}`,
    message: "m",
  });
  const held = [confirm("a"), confirm("b")];
  const writes: string[] = [];
  let echoes = 0;
  const outcomeText = (outcome: QuestionRecordOutcome) =>
    outcome.type === "picked" ? `picked ${outcome.option}` : "closed";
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
    pendingDialogs: (of) => (of.sessionId === "L1" ? held : []),
    appendQuestionRecord: async (to, write) => {
      writes.push(
        `${to.sessionId} ${write.requestId} ${"outcome" in write ? outcomeText(write.outcome) : "asked"}`,
      );
      if ("outcome" in write && echoes++ < 30) {
        void owner.mirrorLeadOutcome(to, write.requestId, write.outcome);
      }
    },
    respond: async () => undefined,
  };
  const owner = createWorkflowOwner(host);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 100));

  await owner.mirrorLeadQuestions();
  await owner.mirrorLeadOutcome(ref("L1"), "a", { type: "closed" });
  await owner.mirrorLeadOutcome(ref("X"), "b", { type: "picked", option: "Yes" });
  await owner.mirrorLeadOutcome(ref("L1"), "b", { type: "closed" });
  await settle();
  await owner.mirrorLeadOutcome(ref("L1"), "a", { type: "closed" });
  await settle();

  expect(writes).toEqual(["wf-1 a asked", "wf-1 b asked", "wf-1 a closed", "wf-1 b closed"]);
});
