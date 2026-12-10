import { expect, test } from "@playwright/test";
import type { HostUiResponse, SessionRef } from "@pi-gui/session-driver";
import type { SessionExtensionDialogRecord } from "../../contracts/desktop-state";
import type { WorkflowNode, WorkflowRecord } from "../../contracts/workflows";
import {
  createWorkflowOwner,
  type WorkflowOwnerHost,
} from "../../electron/workflows/app-store-workflows";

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
  const delivered: { ref: SessionRef; text: string }[] = [];
  const responded: { ref: SessionRef; response: HostUiResponse }[] = [];
  const host: WorkflowOwnerHost = {
    workflows: () => workflows,
    saveWorkflows: async () => undefined,
    workspacePath: () => undefined,
    isArchived: () => false,
    isRunning: () => false,
    archiveLead: async () => undefined,
    threadTitle: () => "Epic thread",
    startLead: async () => {
      throw new Error("not expected");
    },
    deliver: async (to, text) => {
      delivered.push({ ref: to, text });
    },
    pendingDialogs: (of) => dialogs[of.sessionId] ?? [],
    respond: async (of, response) => {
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

  const result = await owner.answerQuestion(ref("wf-1"), "q1", "Postgres");
  expect(result).toMatchObject({ answered: true, taskId: "TASK-1.2", question: "Which database?" });
  expect(responded).toEqual([{ ref: ref("L1"), response: { requestId: "q1", value: "Postgres" } }]);
});
