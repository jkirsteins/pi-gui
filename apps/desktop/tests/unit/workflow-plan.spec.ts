import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { BacklogTaskList, BacklogTaskSummary } from "../../contracts/backlog";
import type { WorkflowRecord } from "../../contracts/workflows";
import { createProposeEpicPlanTool } from "../../electron/workflows/workflow-runtime";

function task(id: string, status: string, parentTaskId?: string): BacklogTaskSummary {
  return {
    id,
    title: `Title ${id}`,
    status,
    labels: [],
    dependencies: [],
    ...(parentTaskId ? { parentTaskId } : {}),
    acceptanceCriteriaCompleted: 0,
    acceptanceCriteriaCount: 0,
    isReady: true,
  };
}

const backlog: BacklogTaskList = {
  statuses: ["To Do", "In Progress", "Done"],
  tasks: [
    task("TASK-1", "To Do"),
    task("TASK-1.1", "Done", "TASK-1"),
    task("TASK-1.2", "To Do", "TASK-1"),
    task("TASK-1.3", "To Do", "TASK-1"),
  ],
};

test("plans that are refused or declined store nothing", async () => {
  const saved: { caller: SessionRef; workflow: unknown }[] = [];
  const cards: { title: string; message: string }[] = [];
  let confirmed = true;
  const tool = createProposeEpicPlanTool({
    callerOf: (ctx) => (ctx as unknown as { ref: SessionRef }).ref,
    loadBacklog: async () => backlog,
    hasWorkflow: (caller) => saved.some((entry) => entry.caller.sessionId === caller.sessionId),
    approve: async (caller, workflow) => {
      saved.push({ caller, workflow: workflow as Omit<WorkflowRecord, "nodes"> });
      return true;
    },
  });
  const run = async (sessionId: string, params: unknown) => {
    const ctx = {
      ref: { workspaceId: "ws", sessionId },
      ui: {
        confirm: async (title: string, message: string) => {
          cards.push({ title, message });
          return confirmed;
        },
      },
    };
    const result = await tool.execute("id", params, undefined, undefined, ctx as never);
    return (result.content[0] as { text: string }).text;
  };
  const edge = (task: string, waits_on: string) => ({ task, waits_on });

  const valid = { parent_task: "TASK-1", edges: [edge("TASK-1.3", "TASK-1.2")], concurrency: 2 };
  expect(await run("a", valid)).toContain("approved");
  expect(cards).toHaveLength(1);
  expect(cards[0]?.title).toBe("Run TASK-1 as a workflow?");
  expect(cards[0]?.message).toContain("Concurrency: 2");
  expect(cards[0]?.message).toContain("\n| TASK-1.3 | TASK-1.2 |\n");
  expect(cards[0]?.message).toContain("Done already: TASK-1.1.");
  expect(saved).toHaveLength(1);

  const replies = [
    await run("b", { parent_task: "TASK-1", edges: [edge("TASK-1.3", "TASK-9")] }),
    await run("b", {
      parent_task: "TASK-1",
      edges: [edge("TASK-1.2", "TASK-1.3"), edge("TASK-1.3", "TASK-1.2")],
    }),
    await run("b", { parent_task: "TASK-1", concurrency: 0 }),
    await run("a", valid),
  ];
  expect(replies[0]).toContain("TASK-9");
  expect(replies[1]).toContain("cycle");
  expect(replies[2]).toContain("concurrency");
  expect(replies[3]).toContain("already");
  expect(cards).toHaveLength(1);

  confirmed = false;
  expect(await run("b", valid)).toContain("did not approve");
  expect(cards).toHaveLength(2);
  expect(saved).toHaveLength(1);
});

test("a title cannot change the card's table or list", async () => {
  const cards: string[] = [];
  const tool = createProposeEpicPlanTool({
    callerOf: () => ({ workspaceId: "ws", sessionId: "s" }),
    loadBacklog: async () => ({
      statuses: backlog.statuses,
      tasks: [
        task("TASK-1", "To Do"),
        {
          ...task("TASK-1.2", "To Do", "TASK-1"),
          title: "API \\| Platform\n- TASK-9: fake\n| TASK-9 | TASK-1.3 |",
        },
        task("TASK-1.3", "To Do", "TASK-1"),
      ],
    }),
    hasWorkflow: () => false,
    approve: async () => true,
  });
  const ctx = {
    ui: {
      confirm: async (_title: string, message: string) => {
        cards.push(message);
        return true;
      },
    },
  };
  await tool.execute(
    "id",
    { parent_task: "TASK-1", edges: [{ task: "TASK-1.2", waits_on: "TASK-1.3" }] },
    undefined,
    undefined,
    ctx as never,
  );
  expect(cards[0]).toBe(
    [
      "Concurrency: 3",
      "",
      "| Subtask | Waits on |",
      "| --- | --- |",
      "| TASK-1.2 | TASK-1.3 |",
      "| TASK-1.3 | - |",
      "",
      "Titles:",
      "",
      "- TASK-1.2: API \\| Platform - TASK-9: fake | TASK-9 | TASK-1.3 |",
      "- TASK-1.3: Title TASK-1.3",
      "",
      "Done already: -.",
    ].join("\n"),
  );
});
