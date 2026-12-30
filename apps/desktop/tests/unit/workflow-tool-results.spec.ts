import { expect, test } from "@playwright/test";
import { EMPTY_LEAD_DECISION_SETTINGS, resolvedValues } from "../../contracts/lead-decisions";
import { workflowView, type WorkflowRecord } from "../../contracts/workflows";
import type { AnswerResult } from "../../electron/workflows/app-store-workflows";
import {
  createAnswerSubtaskQuestionTool,
  createUpdateEpicPlanTool,
  type WorkflowToolDeps,
} from "../../electron/workflows/workflow-runtime";

const workflow: WorkflowRecord = {
  id: "W1",
  workspaceId: "ws",
  sessionId: "wf",
  projectWorkspaceId: "project",
  parentTask: "TASK-1",
  parentTitle: "Epic",
  concurrency: 3,
  nodes: [
    { taskId: "TASK-1.1", title: "First", ordinal: 1, waitsOn: [], status: "failed" },
    { taskId: "TASK-1.2", title: "Second", ordinal: 2, waitsOn: ["TASK-1.1"], status: "waiting" },
  ],
};

test("workflow tools mark a refused call", async () => {
  let answer: AnswerResult = { answered: false, reason: "No open question." };
  let approve = false;
  const deps: WorkflowToolDeps = {
    callerOf: () => ({ workspaceId: "ws", sessionId: "wf" }),
    workflowOf: () => workflowView(workflow),
    loadBacklog: async () => {
      throw new Error("not expected");
    },
    changeWorkflow: async () => ({ saved: true }),
    decidesPlanChanges: () => false,
    decisionValues: () => resolvedValues(EMPTY_LEAD_DECISION_SETTINGS, { rootWorkspaceId: "" }),
    answerQuestion: async () => answer,
    approve: async () => true,
  };
  const ctx = { ui: { confirm: async () => approve } } as never;
  const answerTool = createAnswerSubtaskQuestionTool(deps, () => undefined);
  const planTool = createUpdateEpicPlanTool(deps);
  const run = async (tool: typeof planTool, params: unknown) => {
    const result = await tool.execute("call", params as never, undefined, undefined, ctx);
    return {
      text: (result.content[0] as { text: string }).text,
      error: (result.details as { error?: string }).error,
    };
  };
  const params = { question_id: "q1", answer: "eu", decided_by: "user", reason: "Picked." };

  const closed = await run(answerTool, params);
  expect(closed.error).toBe(closed.text);
  answer = { answered: true, taskId: "TASK-1.1", title: "First", question: "Which region?" };
  expect((await run(answerTool, params)).error).toBeUndefined();

  const declined = await run(planTool, { satisfied: ["TASK-1.1"] });
  expect(declined.error).toBe(declined.text);
  approve = true;
  expect((await run(planTool, { satisfied: ["TASK-1.1"] })).error).toBeUndefined();
});
