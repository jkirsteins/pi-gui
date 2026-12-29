import {
  defaultDecisionValues,
  EMPTY_LEAD_DECISION_SETTINGS,
  withDecisionDefault,
  withThreadDecision,
  type LeadDecisionSettings,
} from "../../contracts/lead-decisions";
import { decidesPlanChanges } from "../../contracts/workflow-cards";
import { expect, test } from "@playwright/test";
import { createJiti } from "jiti";
import { createElement } from "react";
import type { SessionRef } from "@pi-gui/session-driver";
import type { BacklogTaskList, BacklogTaskSummary } from "../../contracts/backlog";
import {
  changePlan,
  workflowView,
  type PlanChange,
  type WorkflowNode,
  type WorkflowRecord,
  type WorkflowView,
} from "../../contracts/workflows";
import { planShape } from "../../contracts/workflow-order";
import {
  createWorkflowOwner,
  type WorkflowOwnerHost,
} from "../../electron/workflows/app-store-workflows";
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
    decidesPlanChanges: () => false,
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

  const valid = {
    parent_task: "TASK-1",
    edges: [edge("TASK-1.3", "TASK-1.2")],
    concurrency: 2,
    milestones: ["Base", "Next"],
  };
  expect(await run("a", valid)).toContain("approved");
  expect(cards).toHaveLength(1);
  expect(cards[0]?.title).toBe("Run TASK-1 as a workflow?");
  expect(cards[0]?.message).toContain("Concurrency: 2");
  expect(cards[0]?.message).toContain("\n| TASK-1.3 | TASK-1.2 |\n");
  expect(cards[0]?.message).toContain("Done already: TASK-1.1.");
  expect(saved).toHaveLength(1);

  const replies = [
    await run("b", {
      parent_task: "TASK-1",
      edges: [edge("TASK-1.3", "TASK-9")],
      milestones: ["Base", "Next"],
    }),
    await run("b", {
      parent_task: "TASK-1",
      edges: [edge("TASK-1.2", "TASK-1.3"), edge("TASK-1.3", "TASK-1.2")],
      milestones: ["Base", "Next"],
    }),
    await run("b", { parent_task: "TASK-1", concurrency: 0, milestones: ["Base", "Next"] }),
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

test("only a stored plan marks its tool result as approved", async () => {
  const saved: SessionRef[] = [];
  let confirmed = true;
  const tool = createProposeEpicPlanTool({
    callerOf: (ctx) => (ctx as unknown as { ref: SessionRef }).ref,
    loadBacklog: async () => backlog,
    workflowOf: (caller) =>
      saved.some((entry) => entry.sessionId === caller.sessionId)
        ? ({ nodes: [] } as unknown as WorkflowView)
        : null,
    changeWorkflow: async () => ({ saved: false, reason: "not expected" }),
    answerQuestion: async () => ({ answered: false, reason: "not expected" }),
    approve: async (caller) => {
      if (caller.sessionId === "lost-race") return false;
      saved.push(caller);
      return true;
    },
  });
  const run = async (sessionId: string, params: unknown) => {
    const ctx = {
      ref: { workspaceId: "ws", sessionId },
      ui: { confirm: async () => confirmed },
    };
    const result = await tool.execute("id", params, undefined, undefined, ctx as never);
    return (result.details ?? {}) as { workflowApproved?: unknown };
  };
  const valid = {
    parent_task: "TASK-1",
    edges: [{ task: "TASK-1.3", waits_on: "TASK-1.2" }],
    milestones: ["Base", "Next"],
  };
  const details = [
    await run("a", valid),
    await run("a", valid),
    await run("b", { ...valid, edges: [{ task: "TASK-1.3", waits_on: "TASK-9" }] }),
    await run("lost-race", valid),
  ];
  confirmed = false;
  details.push(await run("b", valid));
  expect(details[0]?.workflowApproved).toBe(true);
  expect(details.slice(1).map((entry) => entry.workflowApproved)).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
});

test("milestone names that do not fit the steps are refused", async () => {
  const saved: unknown[] = [];
  const cards: string[] = [];
  const tool = createProposeEpicPlanTool({
    callerOf: (ctx) => (ctx as unknown as { ref: SessionRef }).ref,
    loadBacklog: async () => backlog,
    workflowOf: () => null,
    changeWorkflow: async () => ({ saved: false, reason: "not expected" }),
    decidesPlanChanges: () => false,
    answerQuestion: async () => ({ answered: false, reason: "not expected" }),
    approve: async (_caller, workflow) => {
      saved.push(workflow);
      return true;
    },
  });
  const run = async (sessionId: string, milestones?: unknown) => {
    const ctx = {
      ref: { workspaceId: "ws", sessionId },
      ui: {
        confirm: async (_title: string, message: string) => {
          cards.push(message);
          return true;
        },
      },
    };
    const params = {
      parent_task: "TASK-1",
      edges: [{ task: "TASK-1.3", waits_on: "TASK-1.2" }],
      ...(milestones === undefined ? {} : { milestones }),
    };
    const result = await tool.execute("id", params, undefined, undefined, ctx as never);
    return (result.content[0] as { text: string }).text;
  };
  const replies = [
    await run("a"),
    await run("b", ["Base"]),
    await run("c", ["Base", " "]),
    await run("d", ["Base", "Next", "Extra"]),
  ];
  for (const reply of replies) {
    expect(reply).toContain("Step 1: TASK-1.1, TASK-1.2");
    expect(reply).toContain("Step 2: TASK-1.3");
    expect(reply).toContain("No plan was stored");
  }
  expect(cards).toHaveLength(0);
  expect(saved).toHaveLength(0);
  expect(tool.description).toContain("outcome");
  const properties = (tool.parameters as { properties: Record<string, { description: string }> })
    .properties;
  expect(properties.milestones?.description).toContain("outcome");
  expect(properties.milestones?.description).toContain("task IDs");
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
    decidesPlanChanges: () => false,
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
    {
      parent_task: "TASK-1",
      edges: [{ task: "TASK-1.2", waits_on: "TASK-1.3" }],
      milestones: ["First", "Second"],
    },
    undefined,
    undefined,
    ctx as never,
  );
  expect(cards[0]).toBe(
    [
      "Concurrency: 3",
      "",
      "Milestones:",
      "",
      "1. First: TASK-1.3",
      "2. Second: TASK-1.2",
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

function changeSetup(decidesPlan: (caller: SessionRef) => boolean = () => false) {
  const entries: unknown[] = [];
  let beforeSave: (() => void) | undefined;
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
  let appendNoteOnce: WorkflowOwnerHost["appendNoteOnce"] = async (_ref, _id, note) => {
    entries.push({ customType: note.customType, details: note.details });
    return true;
  };
  const host: WorkflowOwnerHost = {
    workflows: () => state.workflows,
    saveWorkflows: async (next) => {
      state.workflows = [...next];
      await Promise.resolve();
    },
    workspacePath: () => undefined,
    isArchived: () => false,
    isArchiving: () => false,
    isRunning: () => false,
    archiveLead: async () => undefined,
    publishWorkflows: () => undefined,
    pendingDialogs: () => [],
    openDialogThreads: () => [],
    decidesPlanChanges: decidesPlan,
    cardRoute: () => undefined,
    appendNote: async () => undefined,
    appendNoteOnce: (ref, id, note) => appendNoteOnce(ref, id, note),
    appendQuestionRecord: async () => undefined,
    respond: async () => undefined,
    threadTitle: () => "t",
    startLead: async () => {
      throw new Error("not expected");
    },
    deliver: async () => undefined,
  };
  const owner = createWorkflowOwner(host);
  const cards: { title: string; message: string }[] = [];
  const cardOptions: unknown[] = [];
  let answer: (() => boolean | Promise<boolean>) | undefined;
  const tool = createUpdateEpicPlanTool({
    callerOf: (ctx) => (ctx as unknown as { ref: SessionRef }).ref,
    loadBacklog: async () => changeBacklog,
    workflowOf: (caller) => {
      const found = state.workflows.find((entry) => entry.sessionId === caller.sessionId);
      return found ? workflowView(found) : null;
    },
    changeWorkflow: (caller, change) => {
      beforeSave?.();
      return owner.changeWorkflow(caller, change);
    },
    decidesPlanChanges: decidesPlan,
    answerQuestion: async () => ({ answered: false, reason: "not expected" }),
    approve: async () => true,
  });
  const run = async (params: unknown, sessionId = "wf") => {
    const ctx = {
      ref: { workspaceId: "ws", sessionId },
      ui: {
        confirm: async (title: string, message: string, options?: unknown) => {
          cards.push({ title, message });
          cardOptions.push(options);
          return (await answer?.()) ?? true;
        },
      },
    };
    const result = await tool.execute("id", params, undefined, undefined, ctx as never);
    return (result.content[0] as { text: string }).text;
  };
  return {
    tool,
    owner,
    state,
    cards,
    cardOptions,
    entries,
    host,
    setAppendNoteOnce: (next: WorkflowOwnerHost["appendNoteOnce"]) => (appendNoteOnce = next),
    setBeforeSave: (next: () => void) => (beforeSave = next),
    run,
    setAnswer: (next: () => boolean | Promise<boolean>) => (answer = next),
  };
}

const edge = (task: string, waits_on: string) => ({ task, waits_on });

test("an approved plan change is saved", async () => {
  const { tool, state, cards, run } = changeSetup();
  expect(tool.description).toContain("ask_user");
  expect(tool.description).toContain("lead_decisions.design");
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
  const instructions = workflowAgentInstructions(
    { parentTask: "TASK-1", parentTitle: "Epic" },
    defaultDecisionValues(),
    false,
  );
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
  const expected = before.map((workflow, index) =>
    index === 0
      ? {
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
        }
      : workflow,
  );
  expect(state.workflows).toEqual(expected);
  expect(state.workflows[0]!.nodes.filter((entry) => entry.taskId === "TASK-1.8")).toHaveLength(1);
});

test("milestone names in plan changes", async () => {
  const { owner, state, cards, run, setAnswer } = changeSetup();
  const node = (
    taskId: string,
    status: WorkflowNode["status"],
    waitsOn: string[] = [],
  ): WorkflowNode => ({
    taskId,
    title: taskId,
    ordinal: Number(taskId.slice(-1)),
    waitsOn,
    status,
  });
  state.workflows = [
    {
      ...state.workflows[0]!,
      nodes: [
        node("TASK-1.1", "merged"),
        node("TASK-1.2", "failed"),
        node("TASK-1.3", "waiting", ["TASK-1.2"]),
        node("TASK-1.4", "waiting", ["TASK-1.2"]),
      ],
    },
  ];
  const saved = () => state.workflows[0]!;
  const nodesBefore = structuredClone(saved().nodes);

  const r1 = await run({ milestones: ["Base", "Features"] });
  expect(r1).toContain("approved the change");
  expect(cards[0]?.message).toContain("Base: TASK-1.1, TASK-1.2");
  expect(cards[0]?.message).toContain("Features: TASK-1.3, TASK-1.4");
  expect(saved().milestones).toEqual(["Base", "Features"]);
  expect(saved().nodes).toEqual(nodesBefore);

  await run({ satisfied: ["TASK-1.2"] });
  expect(saved().nodes.find((n) => n.taskId === "TASK-1.2")?.status).toBe("merged");
  expect(saved().milestones).toEqual(["Base", "Features"]);

  const before = structuredClone(saved());
  const cardCount = cards.length;
  const r3 = await run({ drop: ["TASK-1.4"] });
  expect(r3).toContain("give milestones again");
  expect(r3).toContain("Step 2: TASK-1.3");
  const edges = [edge("TASK-1.3", "TASK-1.2"), edge("TASK-1.4", "TASK-1.3")];
  const r4 = await run({ edges, milestones: ["Base", "Features"] });
  expect(r4).toContain("one name per step");
  expect(r4).toContain("Step 3: TASK-1.4");
  expect(cards).toHaveLength(cardCount);
  expect(saved()).toEqual(before);

  await run({ edges, milestones: ["Base", "Core", "Extras"] });
  const lastCard = cards[cards.length - 1]!.message;
  for (const line of ["1. Base: TASK-1.1, TASK-1.2", "2. Core: TASK-1.3", "3. Extras: TASK-1.4"])
    expect(lastCard).toContain(line);
  expect(saved().milestones).toEqual(["Base", "Core", "Extras"]);
  expect(saved().nodes.find((n) => n.taskId === "TASK-1.4")?.waitsOn).toEqual(["TASK-1.3"]);

  const seen = Object.fromEntries(saved().nodes.map((n) => [n.taskId, n.status]));
  const kept = structuredClone(saved());
  const direct = await owner.changeWorkflow(
    { workspaceId: "ws", sessionId: "wf" },
    { satisfied: [], drop: ["TASK-1.4"], seen, shown: "" },
  );
  expect(direct.saved).toBe(false);
  expect(direct.saved === false && direct.reason).toContain("give milestones again");
  expect(saved()).toEqual(kept);

  const mk = (taskId: string, status: WorkflowNode["status"], waitsOn: string[] = []) =>
    node(taskId, status, waitsOn);
  state.workflows = [
    {
      ...state.workflows[0]!,
      milestones: ["One", "Two"],
      nodes: [
        mk("TASK-1.1", "merged"),
        mk("TASK-1.2", "waiting"),
        mk("TASK-1.3", "waiting", ["TASK-1.2"]),
        mk("TASK-1.4", "waiting", ["TASK-1.2"]),
      ],
    },
  ];
  setAnswer(async () => {
    const current = Object.fromEntries(saved().nodes.map((n) => [n.taskId, n.status]));
    const result = await owner.changeWorkflow(
      { workspaceId: "ws", sessionId: "wf" },
      {
        satisfied: [],
        drop: [],
        seen: current,
        edges: [{ task: "TASK-1.3", waitsOn: "TASK-1.2" }],
        milestones: ["One x", "Two x"],
        shown: planShape(
          changePlan(saved().nodes, {
            satisfied: [],
            drop: [],
            seen: current,
            edges: [{ task: "TASK-1.3", waitsOn: "TASK-1.2" }],
          }) as WorkflowNode[],
          ["One x", "Two x"],
        ),
      },
    );
    expect(result).toEqual({ saved: true });
    return true;
  });
  const stale = await run({ milestones: ["One", "Two renamed"] });
  expect(stale).toContain("The plan changed meanwhile.");
  expect(stale).toContain("Nothing was changed");
  expect(saved().milestones).toEqual(["One x", "Two x"]);
  expect(saved().nodes.find((n) => n.taskId === "TASK-1.4")?.waitsOn).toEqual([]);
  setAnswer(() => true);

  const fresh = () => {
    const mk = (taskId: string, status: WorkflowNode["status"], waitsOn: string[] = []) =>
      node(taskId, status, waitsOn);
    state.workflows = [
      {
        ...state.workflows[0]!,
        milestones: ["One", "Two"],
        nodes: [
          mk("TASK-1.1", "merged"),
          mk("TASK-1.2", "failed"),
          mk("TASK-1.3", "waiting", ["TASK-1.2"]),
          mk("TASK-1.4", "waiting", ["TASK-1.2"]),
        ],
      },
    ];
  };
  const cases: { change: Omit<PlanChange, "shown" | "seen">; names: string[] }[] = [
    {
      change: {
        satisfied: [],
        drop: [],
        edges: [{ task: "TASK-1.3", waitsOn: "TASK-1.2" }],
        milestones: ["One x", "Two x"],
      },
      names: ["One x", "Two x"],
    },
    { change: { satisfied: [], drop: [], milestones: ["A", "B"] }, names: ["A", "B"] },
  ];
  for (const { change, names } of cases) {
    fresh();
    setAnswer(async () => {
      const seenNow = Object.fromEntries(saved().nodes.map((n) => [n.taskId, n.status]));
      const result = await owner.changeWorkflow(
        { workspaceId: "ws", sessionId: "wf" },
        {
          ...change,
          seen: seenNow,
          shown: planShape(
            changePlan(saved().nodes, { ...change, seen: seenNow }) as WorkflowNode[],
            names,
          ),
        },
      );
      expect(result).toEqual({ saved: true });
      return true;
    });
    const reply = await run({ satisfied: ["TASK-1.2"] });
    expect(reply).toContain("The plan changed meanwhile.");
    expect(reply).toContain("Nothing was changed");
    expect(saved().nodes.find((n) => n.taskId === "TASK-1.2")?.status).toBe("failed");
    expect(saved().milestones).toEqual(names);
  }
  setAnswer(() => true);
});

test.describe("card markdown", () => {
  let ReactMarkdown: typeof import("react-markdown").default;
  let remarkGfm: typeof import("remark-gfm").default;
  let renderToStaticMarkup: typeof import("react-dom/server").renderToStaticMarkup;
  test.beforeAll(async () => {
    const jiti = createJiti(__filename);
    ReactMarkdown = (await jiti.import<typeof import("react-markdown")>("react-markdown")).default;
    remarkGfm = (await jiti.import<typeof import("remark-gfm")>("remark-gfm")).default;
    ({ renderToStaticMarkup } =
      await jiti.import<typeof import("react-dom/server")>("react-dom/server"));
  });

  test("milestone names show as literal text on the card", async () => {
    const { state, cards, run } = changeSetup();
    state.workflows = [
      {
        ...state.workflows[0]!,
        nodes: [
          { taskId: "TASK-1.1", title: "a", ordinal: 1, waitsOn: [], status: "merged" },
          { taskId: "TASK-1.2", title: "b", ordinal: 2, waitsOn: [], status: "waiting" },
          { taskId: "TASK-1.3", title: "c", ordinal: 3, waitsOn: ["TASK-1.2"], status: "waiting" },
        ],
      },
    ];
    await run({ milestones: ["[x] Release checks", "2. *Next* <b>"] });
    const html = renderToStaticMarkup(
      createElement(ReactMarkdown, { remarkPlugins: [remarkGfm] }, cards[0]!.message),
    );
    expect(html).toContain("<li>[x] Release checks: TASK-1.1, TASK-1.2</li>");
    expect(html).toContain("<li>2. *Next* &lt;b&gt;: TASK-1.3</li>");
    expect(html).not.toContain("<input");
  });
});

const design = { why: "A.", cost: "None.", impact: "B." };

test("only a workflow thread that is no subtask lead decides its plan changes", async () => {
  let settings: LeadDecisionSettings = EMPTY_LEAD_DECISION_SETTINGS;
  const setup = changeSetup((caller) =>
    decidesPlanChanges(
      {
        workflows: setup.state.workflows.map(workflowView),
        workspaces: [],
        leadDecisions: settings,
      },
      caller,
    ),
  );
  const { state, cards, cardOptions, entries, run } = setup;
  state.workflows = [
    state.workflows[0]!,
    {
      ...state.workflows[0]!,
      id: "w2",
      sessionId: "l2",
      parentTask: "TASK-1.2",
      nodes: [{ taskId: "TASK-1.2.1", title: "a", ordinal: 1, waitsOn: [], status: "waiting" }],
    },
  ];
  const decides = (sessionId: string) =>
    decidesPlanChanges(
      { workflows: state.workflows.map(workflowView), workspaces: [], leadDecisions: settings },
      { workspaceId: "ws", sessionId },
    );
  expect([decides("wf"), decides("l2")]).toEqual([false, false]);
  settings = withThreadDecision(EMPTY_LEAD_DECISION_SETTINGS, "ws:wf", "design", "lead");
  settings = withThreadDecision(settings, "ws:l2", "design", "lead");
  expect([decides("wf"), decides("l2")]).toEqual([true, false]);
  settings = withDecisionDefault(EMPTY_LEAD_DECISION_SETTINGS, "ws", "design", "lead");
  expect([decides("wf"), decides("l2")]).toEqual([true, false]);

  const reply = await run({ drop: ["TASK-1.2.1"], lead_decisions: { design } }, "l2");
  expect(cards.map((card) => card.title)).toEqual(["Change the TASK-1.2 workflow?"]);
  expect(cardOptions[0]).toMatchObject({ decisionType: "design" });
  expect(entries).toEqual([]);
  expect(reply).toContain("The user approved the change");
});

const decidedChange = {
  satisfied: ["TASK-1.2"],
  drop: ["TASK-1.6"],
  add: ["TASK-1.8"],
  edges: [edge("TASK-1.4", "TASK-1.2"), edge("TASK-1.5", "TASK-1.3")],
};

test("on Lead decides a plan change is saved with no card and one decision entry", async () => {
  const { state, cards, entries, run } = changeSetup(() => true);
  const reply = await run({ ...decidedChange, lead_decisions: { design } });
  expect(cards).toHaveLength(0);
  const nodes = state.workflows[0]!.nodes;
  const byId = (id: string) => nodes.find((entry) => entry.taskId === id);
  expect(byId("TASK-1.2")?.status).toBe("merged");
  expect(byId("TASK-1.6")).toBeUndefined();
  expect(byId("TASK-1.8")?.waitsOn).toEqual([]);
  expect(byId("TASK-1.4")?.waitsOn).toEqual(["TASK-1.2"]);
  expect(byId("TASK-1.5")?.waitsOn).toEqual(["TASK-1.3"]);
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({
    customType: "pi-gui.decision",
    details: {
      type: "design",
      decidedBy: "workflow-lead",
      ...design,
      what: "Changed the TASK-1 workflow. Count as done: TASK-1.2. Drop: TASK-1.6. Add: TASK-1.8. TASK-1.5 waits on TASK-1.3. TASK-1.8 waits on nothing.",
    },
  });
  expect(reply).toContain("You changed the plan");
  expect(reply).not.toContain("approved");
});

test("on Lead decides a refused or out of date plan change saves nothing and posts no entry", async () => {
  const { state, cards, entries, run, setBeforeSave } = changeSetup(() => true);
  const before = structuredClone(state.workflows);
  const missing = await run(decidedChange);
  for (const word of ["lead_decisions.design", "why", "cost", "impact"])
    expect(missing).toContain(word);
  const noCost = await run({
    ...decidedChange,
    lead_decisions: { design: { ...design, cost: " " } },
  });
  expect(noCost).toContain("lead_decisions.design");
  expect(noCost).toContain("Missing: cost.");
  expect(await run({ drop: ["TASK-1.7"], lead_decisions: { design } })).toContain(
    "only a waiting subtask can be dropped",
  );
  expect(state.workflows).toEqual(before);
  setBeforeSave(() => {
    state.workflows = state.workflows.map((workflow) => ({
      ...workflow,
      nodes: workflow.nodes.map((entry) =>
        entry.taskId === "TASK-1.4" ? { ...entry, status: "running" as const } : entry,
      ),
    }));
  });
  const outdated = await run({ drop: ["TASK-1.6"], lead_decisions: { design } });
  expect(outdated).toContain("Nothing was changed");
  expect(outdated).toContain("decide again");
  expect(cards).toHaveLength(0);
  expect(entries).toHaveLength(0);
  const expected = structuredClone(before);
  expected[0]!.nodes[3]!.status = "running";
  expect(state.workflows).toEqual(expected);
});

test("a switch to Ask me before the save stops a change with no card", async () => {
  let decides = true;
  const { state, cards, entries, run, setBeforeSave } = changeSetup(() => decides);
  const before = structuredClone(state.workflows);
  setBeforeSave(() => (decides = false));
  const call = { drop: ["TASK-1.6"], lead_decisions: { design } };
  const reply = await run(call);
  expect(reply).toContain("the user must approve this change on a card");
  expect(reply).toContain("Nothing was changed");
  expect(cards).toHaveLength(0);
  expect(entries).toHaveLength(0);
  expect(state.workflows).toEqual(before);
  await run(call);
  expect(cards.map((card) => card.title)).toEqual(["Change the TASK-1 workflow?"]);
});

test("a decision entry that was lost after the save is posted later, once", async () => {
  const { state, owner, host, run, setAppendNoteOnce } = changeSetup(() => true);
  const posts: string[] = [];
  setAppendNoteOnce(async (_ref, id) => {
    posts.push(id);
    throw new Error("The pi runtime process exited");
  });
  await run({ drop: ["TASK-1.6"], lead_decisions: { design } });
  const saved = state.workflows[0]!;
  expect(saved.nodes.map((entry) => entry.taskId)).not.toContain("TASK-1.6");
  expect(saved.unpostedDecisions).toHaveLength(1);
  expect(owner.views()[0]).not.toHaveProperty("unpostedDecisions");
  const { id } = saved.unpostedDecisions![0]!;

  posts.length = 0;
  setAppendNoteOnce(async (_ref, postedId) => {
    posts.push(postedId);
    return posts.length > 1;
  });
  const restarted = createWorkflowOwner(host);
  await restarted.tick();
  expect(state.workflows[0]!.unpostedDecisions).toHaveLength(1);
  await restarted.tick();
  expect(state.workflows[0]).not.toHaveProperty("unpostedDecisions");
  await restarted.tick();
  expect(posts).toEqual([id, id]);
});

test("a decision entry is posted only after a write that has it", async () => {
  const { state, owner, host, entries, run } = changeSetup(() => true);
  const before = structuredClone(state.workflows);
  let durable = before;
  let diskFull = true;
  let release!: () => void;
  let disk = new Promise<void>((resolve) => (release = resolve));
  host.saveWorkflows = (next) => {
    state.workflows = [...next];
    const write = disk.then(() => {
      if (diskFull) throw new Error("ENOSPC");
      durable = structuredClone([...next]);
    });
    disk = write.catch(() => undefined);
    return write;
  };

  const call = run({ drop: ["TASK-1.6"], lead_decisions: { design } });
  const refused = expect(call).rejects.toThrow("ENOSPC");
  await expect.poll(() => state.workflows[0]!.unpostedDecisions?.length).toBe(1);
  const pass = owner.tick();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(entries).toHaveLength(0);
  release();
  await refused;
  await pass;
  expect(entries).toHaveLength(0);
  expect(durable).toEqual(before);

  diskFull = false;
  await owner.tick();
  expect(entries).toHaveLength(1);
  expect(durable[0]!.nodes.map((entry) => entry.taskId)).not.toContain("TASK-1.6");
  expect(durable[0]).not.toHaveProperty("unpostedDecisions");
});

test("an approved skip is saved", async () => {
  const asked = changeSetup();
  expect(asked.tool.description).toContain("skip waiting or failed subtasks");
  const before = structuredClone(asked.state.workflows[0]!.nodes);
  const reply = await asked.run({ skip: ["TASK-1.2", "TASK-1.6"] });
  expect(reply).toContain("approved the change");
  expect(asked.cards).toHaveLength(1);
  expect(asked.cards[0]?.message).toContain("Skip: TASK-1.2, TASK-1.6.");
  const nodes = asked.state.workflows[0]!.nodes;
  const byId = (id: string) => nodes.find((entry) => entry.taskId === id)!;
  expect(byId("TASK-1.2")).toMatchObject({ status: "skipped", lead: lead("l2") });
  expect(byId("TASK-1.2").error).toBeUndefined();
  expect(byId("TASK-1.6").status).toBe("skipped");
  expect(byId("TASK-1.4").waitsOn).toEqual(["TASK-1.2"]);
  const others = (list: readonly WorkflowNode[]) =>
    list.filter((entry) => !["TASK-1.2", "TASK-1.6"].includes(entry.taskId));
  expect(others(nodes)).toEqual(others(before));

  const deciding = changeSetup(() => true);
  await deciding.run({ skip: ["TASK-1.2", "TASK-1.6"], lead_decisions: { design } });
  expect(deciding.cards).toHaveLength(0);
  expect(deciding.state.workflows[0]!.nodes).toEqual(nodes);
  expect(deciding.entries).toHaveLength(1);
  expect(deciding.entries[0]).toMatchObject({
    details: { what: expect.stringContaining("Skip: TASK-1.2, TASK-1.6.") },
  });
});

test("skips that are refused, declined or out of date change nothing", async () => {
  const { state, cards, run, setAnswer } = changeSetup();
  const before = structuredClone(state.workflows);
  expect([
    await run({ skip: ["TASK-1.7"] }),
    await run({ skip: ["TASK-1.1"] }),
    await run({ skip: ["TASK-9"] }),
    await run({ skip: ["TASK-1.2"], satisfied: ["TASK-1.2"] }),
    await run({ skip: ["TASK-1.6"], drop: ["TASK-1.6"] }),
  ]).toEqual([
    "TASK-1.7 is running; only a waiting or failed subtask can be skipped. Nothing was changed.",
    "TASK-1.1 is merged; only a waiting or failed subtask can be skipped. Nothing was changed.",
    "TASK-9 is not a subtask of this workflow. Nothing was changed.",
    "TASK-1.2 is named in both skip and satisfied. Nothing was changed.",
    "TASK-1.6 is named in both skip and drop. Nothing was changed.",
  ]);
  expect(cards).toHaveLength(0);
  expect(state.workflows).toEqual(before);

  setAnswer(() => false);
  expect(await run({ skip: ["TASK-1.2"] })).toContain("did not approve");
  expect(cards).toHaveLength(1);
  expect(state.workflows).toEqual(before);

  setAnswer(() => {
    state.workflows = state.workflows.map((workflow) => ({
      ...workflow,
      nodes: workflow.nodes.map((entry) =>
        entry.taskId === "TASK-1.6" ? { ...entry, status: "running" as const } : entry,
      ),
    }));
    return true;
  });
  expect(await run({ skip: ["TASK-1.6"] })).toContain("Nothing was changed");
  expect(cards).toHaveLength(2);
  const expected = structuredClone(before);
  expected[0]!.nodes[5]!.status = "running";
  expect(state.workflows).toEqual(expected);

  setAnswer(() => true);
  await run({ skip: ["TASK-1.2"] });
  const saved = structuredClone(state.workflows);
  expect(await run({ edges: [edge("TASK-1.2", "TASK-1.3")] })).toBe(
    "TASK-1.2 is skipped, so it cannot wait on another subtask. Nothing was changed.",
  );
  expect(state.workflows).toEqual(saved);
});
