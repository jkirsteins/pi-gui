import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { BacklogTaskList, BacklogTaskSummary } from "../../contracts/backlog";
import {
  workflowView,
  type WorkflowNode,
  type WorkflowRecord,
  type WorkflowView,
} from "../../contracts/workflows";
import { createWorkflowOwner } from "../../electron/workflows/app-store-workflows";
import { workflowAgentInstructions } from "../../electron/workflows/workflow-agent-prompt";
import {
  createProposeEpicPlanTool,
  createUpdateEpicPlanTool,
} from "../../electron/workflows/workflow-runtime";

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
    workflowOf: (caller) =>
      saved.some((entry) => entry.caller.sessionId === caller.sessionId)
        ? ({ nodes: [] } as unknown as WorkflowView)
        : null,
    changeWorkflow: async () => ({ saved: false, reason: "not expected" }),
    answerQuestion: async () => ({ answered: false, reason: "not expected" }),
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
  expect(replies[3]).toContain("update_epic_plan");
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
    workflowOf: () => null,
    changeWorkflow: async () => ({ saved: false, reason: "not expected" }),
    answerQuestion: async () => ({ answered: false, reason: "not expected" }),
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

const lead = (sessionId: string) => ({ workspaceId: "ws", sessionId, path: `/tmp/${sessionId}` });

const changeBacklog: BacklogTaskList = {
  statuses: ["To Do", "In Progress", "Done"],
  tasks: [
    task("TASK-1", "To Do"),
    ...[1, 2, 3, 4, 5, 6, 7].map((n) => task(`TASK-1.${n}`, "To Do", "TASK-1")),
    { ...task("TASK-1.8", "To Do", "TASK-1"), ordinal: 8000 },
    task("TASK-1.9", "Done", "TASK-1"),
    task("TASK-1.10", "To Do", "TASK-1"),
    task("TASK-9", "To Do"),
  ],
};

function changeSetup() {
  const node = (
    taskId: string,
    status: WorkflowNode["status"],
    waitsOn: string[] = [],
    extra: Partial<WorkflowNode> = {},
  ): WorkflowNode => ({ taskId, title: taskId, ordinal: 1, waitsOn, status, ...extra });
  const initial: WorkflowRecord = {
    id: "w",
    workspaceId: "ws",
    sessionId: "wf",
    projectWorkspaceId: "ws",
    parentTask: "TASK-1",
    parentTitle: "Epic",
    concurrency: 3,
    nodes: [
      node("TASK-1.1", "merged"),
      node("TASK-1.2", "failed", [], { lead: lead("l2"), error: "closed" }),
      node("TASK-1.3", "failed", [], { error: "no worktree" }),
      node("TASK-1.4", "waiting", ["TASK-1.2"]),
      node("TASK-1.5", "waiting", ["TASK-1.4"]),
      node("TASK-1.6", "waiting"),
      node("TASK-1.7", "running", [], { lead: lead("l7") }),
    ],
  };
  const state = { workflows: [initial] as WorkflowRecord[] };
  const owner = createWorkflowOwner({
    workflows: () => state.workflows,
    saveWorkflows: async (next) => {
      state.workflows = [...next];
      await Promise.resolve();
    },
    workspacePath: () => undefined,
    isArchived: () => false,
    isRunning: () => false,
    archiveLead: async () => undefined,
    publishWorkflows: () => undefined,
    pendingDialogs: () => [],
    respond: async () => undefined,
    threadTitle: () => "t",
    startLead: async () => {
      throw new Error("not expected");
    },
    deliver: async () => undefined,
  });
  const cards: { title: string; message: string }[] = [];
  let answer: (() => boolean | Promise<boolean>) | undefined;
  const tool = createUpdateEpicPlanTool({
    callerOf: (ctx) => (ctx as unknown as { ref: SessionRef }).ref,
    loadBacklog: async () => changeBacklog,
    workflowOf: (caller) => {
      const found = state.workflows.find((entry) => entry.sessionId === caller.sessionId);
      return found ? workflowView(found) : null;
    },
    changeWorkflow: (caller, change) => owner.changeWorkflow(caller, change),
    answerQuestion: async () => ({ answered: false, reason: "not expected" }),
    approve: async () => true,
  });
  const run = async (params: unknown, sessionId = "wf") => {
    const ctx = {
      ref: { workspaceId: "ws", sessionId },
      ui: {
        confirm: async (title: string, message: string) => {
          cards.push({ title, message });
          return (await answer?.()) ?? true;
        },
      },
    };
    const result = await tool.execute("id", params, undefined, undefined, ctx as never);
    return (result.content[0] as { text: string }).text;
  };
  return {
    tool,
    state,
    cards,
    run,
    setAnswer: (next: () => boolean | Promise<boolean>) => (answer = next),
  };
}

const edge = (task: string, waits_on: string) => ({ task, waits_on });

test("an approved plan change is saved", async () => {
  const { tool, state, cards, run } = changeSetup();
  expect(tool.description).toContain("ask_user");
  const before = structuredClone(state.workflows[0]!.nodes);
  const reply = await run({
    satisfied: ["TASK-1.2"],
    drop: ["TASK-1.6"],
    edges: [edge("TASK-1.4", "TASK-1.2"), edge("TASK-1.5", "TASK-1.3")],
  });
  expect(cards).toHaveLength(1);
  expect(cards[0]?.title).toBe("Change the TASK-1 workflow?");
  for (const text of ["Count as done: TASK-1.2", "Drop: TASK-1.6"])
    expect(cards[0]?.message).toContain(text);
  expect(reply).toContain("approved the change");
  const nodes = state.workflows[0]!.nodes;
  expect(nodes.map((entry) => entry.taskId)).not.toContain("TASK-1.6");
  const byId = (id: string) => nodes.find((entry) => entry.taskId === id)!;
  expect(byId("TASK-1.2")).toMatchObject({ status: "merged", lead: lead("l2") });
  expect(byId("TASK-1.2").error).toBeUndefined();
  expect(byId("TASK-1.4")).toMatchObject({ status: "waiting", waitsOn: ["TASK-1.2"] });
  expect(byId("TASK-1.5")).toMatchObject({ status: "waiting", waitsOn: ["TASK-1.3"] });
  expect(byId("TASK-1.1")).toEqual(before[0]);
  expect(byId("TASK-1.3")).toEqual(before[2]);
  expect(byId("TASK-1.7")).toEqual(before[6]);
});

test("plan changes that are refused, declined or out of date change nothing", async () => {
  const { state, cards, run, setAnswer } = changeSetup();
  const before = structuredClone(state.workflows);
  const replies = [
    await run({ drop: ["TASK-1.6"] }, "other"),
    await run({ satisfied: ["TASK-1.4"] }),
    await run({ drop: ["TASK-1.7"] }),
    await run({ edges: [edge("TASK-1.7", "TASK-1.4")] }),
    await run({ edges: [edge("TASK-1.4", "TASK-1.5"), edge("TASK-1.5", "TASK-1.4")] }),
  ];
  expect(replies[0]).toContain("no workflow");
  expect(replies[1]).toContain("TASK-1.4");
  expect(replies[1]).toContain("only a failed subtask can be counted as done");
  expect(replies[2]).toContain("TASK-1.7");
  expect(replies[2]).toContain("only a waiting subtask can be dropped");
  expect(replies[3]).toContain("TASK-1.7");
  expect(replies[3]).toContain("has already started");
  expect(replies[4]).toContain("cycle");
  expect(cards).toHaveLength(0);

  setAnswer(() => false);
  expect(await run({ satisfied: ["TASK-1.2"] })).toContain("did not approve");
  expect(cards).toHaveLength(1);
  expect(state.workflows).toEqual(before);

  setAnswer(() => {
    expect(cards[cards.length - 1]?.message).toContain("| TASK-1.4 | - |");
    expect(cards[cards.length - 1]?.message).toContain("| TASK-1.5 | - |");
    state.workflows = state.workflows.map((workflow) => ({
      ...workflow,
      nodes: workflow.nodes.map((entry) =>
        entry.taskId === "TASK-1.5" ? { ...entry, status: "running" as const } : entry,
      ),
    }));
    return true;
  });
  const outdated = await run({ edges: [] });
  expect(cards).toHaveLength(2);
  expect(outdated).toContain("Nothing was changed");
  const expected = structuredClone(before);
  expected[0]!.nodes[4]!.status = "running";
  expect(state.workflows).toEqual(expected);
});

test("an approved add of subtasks is saved", async () => {
  const { tool, state, cards, run } = changeSetup();
  expect(tool.description).toContain("ask_user");
  expect(tool.description).toContain("filed under the parent");
  const instructions = workflowAgentInstructions({ parentTask: "TASK-1", parentTitle: "Epic" });
  expect(instructions).toContain(
    "joins the running workflow only when the user agrees and you add it with update_epic_plan",
  );
  expect(instructions).not.toContain("it is not part of the running workflow");
  const before = structuredClone(state.workflows[0]!.nodes);
  const first = await run({
    add: ["TASK-1.8", "TASK-1.9"],
    edges: [
      edge("TASK-1.8", "TASK-1.1"),
      edge("TASK-1.9", "TASK-1.1"),
      edge("TASK-1.4", "TASK-1.8"),
      edge("TASK-1.5", "TASK-1.4"),
    ],
  });
  const second = await run({ add: ["TASK-1.10"] });
  expect(cards).toHaveLength(2);
  for (const text of [
    "Add: TASK-1.8, TASK-1.9.",
    "| TASK-1.8 | TASK-1.1 |",
    "| TASK-1.4 | TASK-1.8 |",
    "Done already: TASK-1.1, TASK-1.9.",
  ])
    expect(cards[0]?.message).toContain(text);
  for (const text of ["Add: TASK-1.10.", "| TASK-1.10 | - |"])
    expect(cards[1]?.message).toContain(text);
  expect(first).toContain("approved the change");
  expect(second).toContain("approved the change");
  const nodes = state.workflows[0]!.nodes;
  const byId = (id: string) => nodes.find((entry) => entry.taskId === id)!;
  expect(byId("TASK-1.8")).toMatchObject({
    status: "waiting",
    waitsOn: ["TASK-1.1"],
    title: "Title TASK-1.8",
    ordinal: 8000,
  });
  expect(byId("TASK-1.9")).toMatchObject({
    status: "merged",
    waitsOn: ["TASK-1.1"],
    title: "Title TASK-1.9",
  });
  expect(byId("TASK-1.10")).toMatchObject({
    status: "waiting",
    waitsOn: [],
    title: "Title TASK-1.10",
  });
  expect(byId("TASK-1.4")).toMatchObject({ status: "waiting", waitsOn: ["TASK-1.8"] });
  expect(byId("TASK-1.5")).toMatchObject({ status: "waiting", waitsOn: ["TASK-1.4"] });
  for (const id of ["TASK-1.1", "TASK-1.2", "TASK-1.3", "TASK-1.6", "TASK-1.7"])
    expect(byId(id)).toEqual(before.find((entry) => entry.taskId === id));
});

test("adds that are refused, declined or out of date change nothing", async () => {
  const { state, cards, run, setAnswer } = changeSetup();
  const before = structuredClone(state.workflows);
  const replies = [
    await run({ add: ["TASK-9"] }),
    await run({ add: ["TASK-1.4"] }),
    await run({
      add: ["TASK-1.8"],
      edges: [edge("TASK-1.8", "TASK-1.4"), edge("TASK-1.4", "TASK-1.8")],
    }),
  ];
  expect(replies[0]).toContain("TASK-9");
  expect(replies[0]).toContain("is not a subtask of TASK-1");
  expect(replies[1]).toContain("TASK-1.4");
  expect(replies[1]).toContain("is already in the workflow");
  expect(replies[2]).toContain("cycle");
  expect(cards).toHaveLength(0);

  setAnswer(() => false);
  expect(await run({ add: ["TASK-1.8"] })).toContain("did not approve");
  expect(cards).toHaveLength(1);
  expect(state.workflows).toEqual(before);

  setAnswer(() => {
    state.workflows = state.workflows.map((workflow) => ({
      ...workflow,
      nodes: [
        ...workflow.nodes,
        {
          taskId: "TASK-1.8",
          title: "Title TASK-1.8",
          ordinal: 8000,
          waitsOn: [],
          status: "waiting" as const,
        },
      ],
    }));
    return true;
  });
  const outdated = await run({ add: ["TASK-1.8"] });
  expect(cards).toHaveLength(2);
  expect(outdated).toContain("Nothing was changed");
  const expected = structuredClone(before);
  expected[0]!.nodes.push({
    taskId: "TASK-1.8",
    title: "Title TASK-1.8",
    ordinal: 8000,
    waitsOn: [],
    status: "waiting",
  });
  expect(state.workflows).toEqual(expected);
  expect(state.workflows[0]!.nodes.filter((entry) => entry.taskId === "TASK-1.8")).toHaveLength(1);
});
