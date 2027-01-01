import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { createEmptyDesktopAppState } from "../../contracts/desktop-state";
import { defaultDecisionValues } from "../../contracts/lead-decisions";
import {
  changePlan,
  type PlanChange,
  type WorkflowNode,
  type WorkflowRecord,
  type WorkflowView,
} from "../../contracts/workflows";
import { planShape } from "../../contracts/workflow-order";
import { cardRoute, notificationTarget, threadCards } from "../../contracts/workflow-cards";
import {
  createWorkflowOwner,
  type WorkflowOwnerHost,
} from "../../electron/workflows/app-store-workflows";
import { workflowAgentInstructions } from "../../electron/workflows/workflow-agent-prompt";
import { fakeHost, git, makeRepo, node, record } from "../helpers/workflow-runner-fixture";

const ref = (sessionId: string): SessionRef => ({ workspaceId: "ws", sessionId });

test("two plans approved at once store one workflow", async () => {
  const { host, state } = fakeHost([], "/nowhere");
  const owner = createWorkflowOwner(host);
  const results = await Promise.all([
    owner.addWorkflow(record([node("A", 1)])),
    owner.addWorkflow({ ...record([node("A", 1)]), id: "w2" }),
  ]);
  expect(results.sort()).toEqual([false, true]);
  expect(state.workflows).toHaveLength(1);
});

test("a lead start cut off by a restart fails the subtask and starts no second lead", async () => {
  const { project } = makeRepo();
  let starts = 0;
  const startLead = () => {
    starts += 1;
    return new Promise<never>(() => undefined);
  };
  const first = fakeHost([record([node("TASK-1.2", 1)])], project, { startLead });
  createWorkflowOwner(first.host)
    .tick()
    .catch(() => undefined);
  await expect.poll(() => starts).toBe(1);

  const second = fakeHost(structuredClone(first.state.workflows), project, { startLead });
  await createWorkflowOwner(second.host).tick();
  expect(starts).toBe(1);
  const saved = second.state.workflows[0]!.nodes[0]!;
  expect(saved.status).toBe("failed");
  expect(saved.error).toContain("The app stopped while starting this lead");
});

test("a workflow archived during a start starts no further lead", async () => {
  const { project } = makeRepo();
  let starts = 0;
  const fake = fakeHost([record([node("A", 1), node("B", 2)], 2)], project, {
    startLead: async () => {
      starts += 1;
      fake.state.archived = true;
      return { ref: ref(`lead-${starts}`), path: project };
    },
  });
  await createWorkflowOwner(fake.host).tick();
  expect(starts).toBe(1);
});

test("a lead starts from the base branch in a clone that does not track it", async () => {
  const { project, origin, root } = makeRepo(["jk"]);
  mkdirSync(join(project, "openspec"));
  writeFileSync(join(project, "openspec", "lifecycle.json"), '{"base":"jk"}');
  const path = join(root, "lead");
  const fake = fakeHost([record([node("A", 1)])], project, {
    startLead: async ({ startPoint }) => {
      git(project, "worktree", "add", "-q", "-b", "pi/x", path, startPoint);
      return { ref: ref("lead"), path };
    },
  });
  await createWorkflowOwner(fake.host).tick();
  expect(fake.state.workflows[0]!.nodes[0]!.status).toBe("running");
  expect(git(path, "rev-parse", "HEAD")).toBe(git(root, "--git-dir", origin, "rev-parse", "jk"));
});

test("a workflow archived while its start is being saved starts no lead", async () => {
  const { project } = makeRepo();
  let starts = 0;
  let saves = 0;
  const fake = fakeHost([record([node("A", 1)], 1)], project, {
    startLead: async () => {
      starts += 1;
      throw new Error("startLead is not expected");
    },
  });
  const save = fake.host.saveWorkflows;
  fake.host.saveWorkflows = async (next) => {
    saves += 1;
    if (saves === 1) fake.state.archived = true;
    await save(next);
  };
  await createWorkflowOwner(fake.host).tick();
  expect(starts).toBe(0);
  expect(fake.state.workflows[0]!.nodes[0]!.status).toBe("waiting");
});

function leadWith(state: Record<string, unknown>): { path: string } {
  const path = realpathSync(mkdtempSync(join(tmpdir(), "workflow-lead-")));
  mkdirSync(join(path, ".pi-gui", "bundled-plugins", "lifecycle"), { recursive: true });
  writeFileSync(
    join(path, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify(state),
  );
  return { path };
}

function started(taskId: string, ordinal: number, state: Record<string, unknown>): WorkflowNode {
  const lead = leadWith(state);
  return {
    ...node(taskId, ordinal),
    status: "running",
    lead: { workspaceId: "ws", sessionId: `lead-${taskId}`, path: lead.path },
  };
}

test("a failed subtask wakes the workflow thread once", async () => {
  const { project } = makeRepo();
  const messages: string[] = [];
  const senders: { text: string; sender: Parameters<WorkflowOwnerHost["deliver"]>[2] }[] = [];
  const briefs: Parameters<WorkflowOwnerHost["deliver"]>[2][] = [];
  let taking = false;
  let overlap = false;
  const deliver: WorkflowOwnerHost["deliver"] = async (to, text, sender) => {
    if (to.sessionId === "lead-1.5") {
      briefs.push(sender);
      throw new Error("session closed");
    }
    if (to.sessionId !== "wf") return;
    if (taking) overlap = true;
    taking = true;
    messages.push(text);
    senders.push({ text, sender });
    await new Promise((resolve) => setTimeout(resolve, 20));
    taking = false;
  };
  const leadPath = leadWith({ stage: "discuss" }).path;
  const startLead: WorkflowOwnerHost["startLead"] = async ({ title }) => {
    if (title.startsWith("TASK-1.4")) throw new Error("no worktree");
    return { ref: ref("lead-1.5"), path: leadPath };
  };
  const first = fakeHost(
    [
      record([
        started("TASK-1.2", 1, { stage: "done", outcome: "closed", reason: "fixed elsewhere" }),
        { ...node("TASK-1.3", 2), status: "running" },
        node("TASK-1.4", 3),
        node("TASK-1.5", 4),
        node("TASK-1.6", 5, ["TASK-1.2"]),
      ]),
    ],
    project,
    { deliver, startLead },
  );
  const owner = createWorkflowOwner(first.host);
  await owner.tick();
  const nodes = first.state.workflows[0]!.nodes;
  expect(nodes.map((entry) => entry.status)).toEqual([
    "failed",
    "failed",
    "failed",
    "failed",
    "waiting",
  ]);
  expect(nodes[3]!.lead).toEqual({ workspaceId: "ws", sessionId: "lead-1.5", path: leadPath });
  expect(nodes[4]!.lead).toBeUndefined();
  await owner.tick();
  const second = fakeHost(structuredClone(first.state.workflows), project, { deliver, startLead });
  await createWorkflowOwner(second.host).tick();

  expect(messages).toHaveLength(4);
  expect(overlap).toBe(false);
  const about = (id: string) => messages.find((text) => text.includes(`Subtask ${id} `))!;
  for (const word of [
    "without a merge",
    "closed",
    "fixed elsewhere",
    "TASK-1.6",
    "ask_user",
    "update_epic_plan",
  ])
    expect(about("TASK-1.2")).toContain(word);
  expect(about("TASK-1.3")).toContain("The app stopped while starting this lead");
  expect(about("TASK-1.4")).toContain("no worktree");
  for (const word of ["could not start", "session closed"])
    expect(about("TASK-1.5")).toContain(word);

  const senderOf = (id: string) =>
    senders.find((entry) => entry.text.includes(`Subtask ${id} `))!.sender;
  const from = (subtask: string) => ({ kind: "workflow", parentTask: "TASK-1", subtask });
  expect(senderOf("TASK-1.2")).toEqual({
    appSender: from("TASK-1.2"),
    thread: ref("lead-TASK-1.2"),
  });
  expect(senderOf("TASK-1.3")).toEqual({ appSender: from("TASK-1.3") });
  expect(senderOf("TASK-1.4")).toEqual({ appSender: from("TASK-1.4") });
  expect(senderOf("TASK-1.5")).toEqual({ appSender: from("TASK-1.5"), thread: ref("lead-1.5") });
  expect(briefs).toEqual([
    { appSender: { kind: "workflow", parentTask: "TASK-1" }, thread: ref("wf") },
  ]);
});

test("a failed subtask's message tells a thread that decides its plan changes to decide", async () => {
  const { project } = makeRepo();
  const messages: string[] = [];
  const fake = fakeHost(
    [
      record([
        started("TASK-1.2", 1, { stage: "done", outcome: "closed", reason: "fixed elsewhere" }),
        node("TASK-1.6", 2, ["TASK-1.2"]),
      ]),
    ],
    project,
    {
      decidesPlanChanges: () => true,
      deliver: async (to, text) => {
        if (to.sessionId === "wf") messages.push(text);
      },
    },
  );
  await createWorkflowOwner(fake.host).tick();
  expect(messages).toHaveLength(1);
  for (const word of [
    "closed",
    "fixed elsewhere",
    "TASK-1.6",
    "update_epic_plan",
    "lead_decisions.design",
  ])
    expect(messages[0]).toContain(word);
  expect(messages[0]).not.toContain("ask_user");
});

test("a completed subtask counts as merged, also in a record saved before", async () => {
  const { project } = makeRepo();
  const messages: string[] = [];
  let leads = 0;
  const done = started("TASK-1.2", 1, {
    stage: "done",
    outcome: "completed",
    reason: "already on the base",
  });
  const savedFailed = {
    ...started("TASK-1.3", 2, { stage: "done", outcome: "completed" }),
    status: "failed" as const,
    error: "old",
  };
  const fake = fakeHost(
    [
      record([
        done,
        savedFailed,
        node("TASK-1.4", 3, ["TASK-1.2"]),
        node("TASK-1.5", 4, ["TASK-1.3"]),
      ]),
    ],
    project,
    {
      startLead: async () => {
        leads += 1;
        return { ref: ref(`new-${leads}`), path: leadWith({ stage: "discuss" }).path };
      },
      deliver: async (to, text) => {
        if (to.sessionId === "wf") messages.push(text);
      },
    },
  );
  await createWorkflowOwner(fake.host).tick();
  const nodes = fake.state.workflows[0]!.nodes;
  expect(nodes.map((entry) => entry.status)).toEqual(["merged", "merged", "running", "running"]);
  expect(nodes[1]!.error).toBeUndefined();
  expect(nodes[2]!.lead).toBeDefined();
  expect(nodes[3]!.lead).toBeDefined();
  expect(messages).toHaveLength(2);
  for (const word of ["TASK-1.2", "without a merge", "already on the base", "TASK-1.4"])
    expect(messages[0]).toContain(word);
  for (const word of ["TASK-1.3", "without a merge", "TASK-1.5"])
    expect(messages[1]).toContain(word);
  for (const text of messages) expect(text).not.toContain("ask_user");
});

test("a lead cut off before it has its first message fails after a restart", async () => {
  const { project } = makeRepo();
  let starts = 0;
  let briefed = false;
  const first = fakeHost([record([node("TASK-1.2", 1)])], project, {
    startLead: async () => {
      starts += 1;
      return { ref: ref("lead-1"), path: leadWith({ stage: "discuss" }).path };
    },
    deliver: (to) => {
      if (to.sessionId === "lead-1") briefed = true;
      return new Promise(() => undefined);
    },
  });
  createWorkflowOwner(first.host)
    .tick()
    .catch(() => undefined);
  await expect.poll(() => briefed).toBe(true);
  expect(first.state.workflows[0]!.nodes[0]).toMatchObject({ status: "running" });
  expect(first.state.workflows[0]!.nodes[0]!.lead).toBeUndefined();

  const messages: string[] = [];
  const second = fakeHost(structuredClone(first.state.workflows), project, {
    startLead: async () => {
      starts += 1;
      throw new Error("a second lead is not expected");
    },
    deliver: async (to, text) => {
      if (to.sessionId === "wf") messages.push(text);
    },
  });
  await createWorkflowOwner(second.host).tick();
  const saved = second.state.workflows[0]!.nodes[0]!;
  expect(saved.status).toBe("failed");
  expect(saved.error).toContain("The app stopped while starting this lead");
  expect(starts).toBe(1);
  expect(messages).toHaveLength(1);
  expect(messages[0]).toMatch(/^Subtask TASK-1\.2 /);
});

test("a lead belongs to its workflow before its first run", async () => {
  const { project } = makeRepo();
  const published: WorkflowView[][] = [];
  let atBrief: WorkflowView[] | undefined;
  let owner: ReturnType<typeof createWorkflowOwner> | undefined;
  const fake = fakeHost([record([node("TASK-1.2", 1)])], project, {
    startLead: async () => ({ ref: ref("lead-1"), path: leadWith({ stage: "discuss" }).path }),
    deliver: (to) => {
      if (to.sessionId === "lead-1") atBrief = published[published.length - 1];
      return new Promise(() => undefined);
    },
    publishWorkflows: () => {
      published.push(owner!.views());
    },
  });
  owner = createWorkflowOwner(fake.host);
  owner.tick().catch(() => undefined);
  await expect.poll(() => atBrief !== undefined).toBe(true);

  expect(fake.state.workflows[0]!.nodes[0]!.lead).toBeUndefined();
  expect(atBrief![0]!.nodes[0]!.lead).toEqual(ref("lead-1"));

  const confirm = {
    kind: "confirm" as const,
    requestId: "d1",
    title: "Approve design: A",
    message: "Design A is ready.",
  };
  const state = {
    ...createEmptyDesktopAppState(),
    workflows: atBrief!,
    sessionExtensionUiBySession: {
      "ws:lead-1": { statuses: [], widgets: [], notices: [], pendingDialogs: [confirm] },
    },
  };
  expect(threadCards(state, ref("lead-1"))).toEqual([]);
  expect(cardRoute(state, ref("lead-1"), confirm)).toMatchObject({
    entry: ref("wf"),
    toAgent: true,
    agentDecides: false,
    subtask: { taskId: "TASK-1.2" },
  });
  expect(threadCards(state, ref("wf"))).toEqual([]);
  expect(notificationTarget(state, ref("lead-1"), confirm)).toBeUndefined();
});

test("a hung remote fails the subtask instead of hanging", async () => {
  const { project, root } = makeRepo(["jk"]);
  mkdirSync(join(project, "openspec"));
  writeFileSync(join(project, "openspec", "lifecycle.json"), '{"base":"jk"}');
  git(project, "remote", "set-url", "origin", "ssh://example.invalid/repo");
  git(
    project,
    "config",
    "core.sshCommand",
    `sh -c 'echo $$ > "${root}/held.pid"; exec sleep 3600' --`,
  );
  let starts = 0;
  const fake = fakeHost([record([node("A", 1)])], project, {
    startLead: async () => {
      starts += 1;
      return { ref: ref("lead"), path: project };
    },
  });
  try {
    await createWorkflowOwner(fake.host, { fetchTimeoutMs: 1000 }).tick();
    const saved = fake.state.workflows[0]!.nodes[0]!;
    expect(saved.status).toBe("failed");
    expect(saved.error).toBe("git fetch timed out after 1 s");
    expect(starts).toBe(0);
  } finally {
    const pidFile = join(root, "held.pid");
    if (existsSync(pidFile)) {
      try {
        process.kill(Number(readFileSync(pidFile, "utf8").trim()));
      } catch {
        // Already gone.
      }
    }
  }
});

test("an added subtask starts once its dependencies are merged", async () => {
  const { project } = makeRepo();
  let leads = 0;
  const fake = fakeHost(
    [
      record([
        { ...node("TASK-1.1", 1), status: "merged" },
        started("TASK-1.2", 2, { stage: "discuss" }),
      ]),
    ],
    project,
    {
      startLead: async () => {
        leads += 1;
        return { ref: ref(`new-${leads}`), path: leadWith({ stage: "discuss" }).path };
      },
    },
  );
  const owner = createWorkflowOwner(fake.host);
  const plan: Omit<PlanChange, "shown"> = {
    satisfied: [],
    drop: [],
    add: [
      { taskId: "TASK-1.3", title: "TASK-1.3", ordinal: 3, status: "waiting" },
      { taskId: "TASK-1.4", title: "TASK-1.4", ordinal: 4, status: "waiting" },
    ],
    edges: [
      { task: "TASK-1.3", waitsOn: "TASK-1.1" },
      { task: "TASK-1.4", waitsOn: "TASK-1.2" },
    ],
    seen: { "TASK-1.1": "merged", "TASK-1.2": "running" },
  };
  const result = await owner.changeWorkflow(ref("wf"), {
    ...plan,
    shown: planShape(changePlan(fake.state.workflows[0]!.nodes, plan) as WorkflowNode[], undefined),
  });
  expect(result).toEqual({ saved: true });
  await owner.tick();
  const nodes = fake.state.workflows[0]!.nodes;
  const byId = (id: string) => nodes.find((entry) => entry.taskId === id)!;
  expect(byId("TASK-1.3").status).toBe("running");
  expect(byId("TASK-1.3").lead).toBeDefined();
  expect(byId("TASK-1.4").status).toBe("waiting");
  expect(byId("TASK-1.4").lead).toBeUndefined();
  expect(leads).toBe(1);
});

test("a skipped subtask stays skipped over later runs and its dependents start", async () => {
  const { project } = makeRepo();
  const messages: string[] = [];
  const archived: SessionRef[] = [];
  const overrides: Partial<WorkflowOwnerHost> = {
    startLead: async () => ({ ref: ref("new-lead"), path: leadWith({ stage: "discuss" }).path }),
    deliver: async (to, text) => {
      if (to.sessionId === "wf") messages.push(text);
    },
    archiveLead: async (lead) => {
      archived.push(lead);
      return true;
    },
  };
  const failed = {
    ...started("TASK-1.2", 1, { stage: "done", outcome: "closed" }),
    status: "failed" as const,
    error: "closed",
  };
  const first = fakeHost([record([failed, node("TASK-1.3", 2, ["TASK-1.2"])])], project, overrides);
  const owner = createWorkflowOwner(first.host);
  const change = {
    satisfied: [],
    drop: [],
    skip: ["TASK-1.2"],
    seen: { "TASK-1.2": "failed", "TASK-1.3": "waiting" } as const,
  };
  const after = changePlan(first.state.workflows[0]!.nodes, change) as WorkflowNode[];
  expect(
    await owner.changeWorkflow(ref("wf"), { ...change, shown: planShape(after, undefined) }),
  ).toEqual({ saved: true });
  const expectSkipped = (state: { workflows: readonly WorkflowRecord[] }) => {
    const [skipped, dependent] = state.workflows[0]!.nodes;
    expect(skipped).toMatchObject({ status: "skipped", lead: failed.lead });
    expect(skipped!.leadArchived).toBeUndefined();
    expect(dependent!.lead).toBeDefined();
  };
  await owner.tick();
  expectSkipped(first.state);

  writeFileSync(
    join(failed.lead!.path, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify({ stage: "done", outcome: "completed" }),
  );
  await owner.tick();
  expectSkipped(first.state);
  const second = fakeHost(structuredClone(first.state.workflows), project, overrides);
  await createWorkflowOwner(second.host).tick();
  expectSkipped(second.state);
  expect(archived).toEqual([]);
  expect(messages.filter((text) => text.includes("TASK-1.2"))).toEqual([]);
});

test("the workflow thread is told that it can skip a subtask", async () => {
  const { project } = makeRepo();
  const message = async (decides: boolean) => {
    const messages: string[] = [];
    const fake = fakeHost(
      [record([started("TASK-1.2", 1, { stage: "done", outcome: "closed" })])],
      project,
      {
        decidesPlanChanges: () => decides,
        deliver: async (to, text) => {
          if (to.sessionId === "wf") messages.push(text);
        },
      },
    );
    await createWorkflowOwner(fake.host).tick();
    expect(messages).toHaveLength(1);
    return messages[0]!;
  };
  const asks = await message(false);
  const decides = await message(true);
  for (const text of [asks, decides]) {
    expect(text).toContain("satisfied");
    expect(text).toContain("skip");
  }
  expect(asks).toContain("ask_user");
  expect(decides).not.toContain("ask_user");

  const lines = workflowAgentInstructions(
    { parentTask: "TASK-1", parentTitle: "Epic" },
    defaultDecisionValues(),
    false,
  ).split("\n");
  expect(
    lines.filter((line) =>
      ["skip", "update_epic_plan", "ask_user"].every((word) => line.includes(word)),
    ),
  ).toHaveLength(1);
});

/** A lead folder whose task is done with the given outcome. */
function doneLead(sessionId: string, outcome: "completed" | "closed") {
  const path = mkdtempSync(join(tmpdir(), "workflow-race-"));
  const folder = join(path, ".pi-gui", "bundled-plugins", "lifecycle");
  mkdirSync(folder, { recursive: true });
  const finish = (next: string) =>
    writeFileSync(join(folder, "state.json"), JSON.stringify({ stage: "done", outcome: next }));
  finish(outcome);
  return { ref: { ...ref(sessionId), path }, finish };
}

async function skipNow(
  owner: ReturnType<typeof createWorkflowOwner>,
  nodes: readonly WorkflowNode[],
  taskId: string,
) {
  const change = {
    satisfied: [],
    drop: [],
    skip: [taskId],
    seen: Object.fromEntries(nodes.map((entry) => [entry.taskId, entry.status])),
  };
  const after = changePlan(nodes, change);
  if (typeof after === "string") throw new Error(after);
  expect(
    await owner.changeWorkflow(ref("wf"), { ...change, shown: planShape(after, undefined) }),
  ).toEqual({ saved: true });
}

test("a skip saved during a tick is not overwritten by that tick", async () => {
  const target = doneLead("l2", "closed");
  const fake = fakeHost(
    [
      record([
        { ...node("TASK-1.1", 1), status: "running", lead: doneLead("l1", "completed").ref },
        { ...node("TASK-1.2", 2), status: "failed", lead: target.ref },
      ]),
    ],
    "",
    { workspacePath: () => undefined },
  );
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const save = fake.host.saveWorkflows;
  let held = false;
  fake.host.saveWorkflows = async (records) => {
    await save(records);
    if (held) return;
    held = true;
    entered.resolve();
    await release.promise;
  };
  const owner = createWorkflowOwner(fake.host);
  const tick = owner.tick();
  await entered.promise;
  try {
    await skipNow(owner, fake.state.workflows[0]!.nodes, "TASK-1.2");
    target.finish("completed");
  } finally {
    release.resolve();
    await tick;
  }
  expect(fake.state.workflows[0]!.nodes[1]!.status).toBe("skipped");
});

test("a skip saved during a tick stops that tick from archiving the skipped lead", async () => {
  const failed = (taskId: string, ordinal: number): WorkflowNode => ({
    ...node(taskId, ordinal),
    status: "failed",
    lead: doneLead(taskId, "closed").ref,
  });
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const archived: string[] = [];
  const fake = fakeHost([record([failed("TASK-1.1", 1), failed("TASK-1.2", 2)])], "", {
    workspacePath: () => undefined,
    archiveLead: async (lead) => {
      if (lead.sessionId === "TASK-1.1") {
        entered.resolve();
        await release.promise;
      }
      archived.push(lead.sessionId);
      return true;
    },
  });
  const owner = createWorkflowOwner(fake.host);
  const tick = owner.tick();
  await entered.promise;
  try {
    await skipNow(owner, fake.state.workflows[0]!.nodes, "TASK-1.2");
  } finally {
    release.resolve();
    await tick;
  }
  expect(archived).toEqual(["TASK-1.1"]);
  expect(fake.state.workflows[0]!.nodes[1]!.leadArchived).toBeUndefined();
});

test("the workflow thread is told once when no subtask is left to run", async () => {
  const { project } = makeRepo();
  const messages: { text: string; sender: Parameters<WorkflowOwnerHost["deliver"]>[2] }[] = [];
  const deliver: WorkflowOwnerHost["deliver"] = async (to, text, sender) => {
    if (to.sessionId === "wf") messages.push({ text, sender });
  };
  let busy = false;
  const isRunning: WorkflowOwnerHost["isRunning"] = (ref) => busy && ref.sessionId === "wf";
  const last = started("TASK-1.5", 4, { stage: "build" });
  const first = fakeHost(
    [
      record([
        { ...node("TASK-1.2", 1), status: "merged" },
        { ...node("TASK-1.3", 2), status: "skipped" },
        { ...node("TASK-1.4", 3), status: "failed" },
        last,
      ]),
    ],
    project,
    { deliver, isRunning, archiveLead: async () => true },
  );
  const owner = createWorkflowOwner(first.host);

  // One subtask still works: nothing is said.
  await owner.tick();
  expect(messages).toEqual([]);
  expect(first.state.workflows[0]!.toldNothingLeft).toBeUndefined();

  // Its lead ends merged. One subtask ended without a merge, so the first pass only notes it.
  writeFileSync(
    join(last.lead!.path, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify({ stage: "done" }),
  );
  await owner.tick();
  expect(first.state.workflows[0]!.nodes.map((entry) => entry.status)).toEqual([
    "merged",
    "skipped",
    "failed",
    "merged",
  ]);
  expect(messages).toEqual([]);

  // While the workflow thread runs, nothing is sent and nothing is marked.
  busy = true;
  await owner.tick();
  expect(messages).toEqual([]);
  expect(first.state.workflows[0]!.toldNothingLeft).toBeUndefined();

  // The thread is idle: it is told, with what the plan shows and no verdict.
  busy = false;
  await owner.tick();
  expect(messages).toHaveLength(1);
  expect(messages[0]!.text.split("\n")).toEqual([
    "No subtask of the epic workflow for TASK-1 is left to run: 2 merged, 1 skipped, 1 ended without a merge (TASK-1.4).",
    "A subtask that ended without a merge is still open in the plan. Find out for each one whether its work is still wanted. When the user put it off and did not drop it, ask them. Skip it with update_epic_plan only when its work is not wanted.",
    "This says nothing about the epic's goal. Read the epic's backlog task and check its goal and its acceptance criteria against what was merged.",
    "When the goal is met, finish the epic as your instructions say. When it is not, tell the user what is missing and which subtasks would close the gap, and leave this thread open.",
  ]);
  expect(messages[0]!.sender).toEqual({ appSender: { kind: "workflow", parentTask: "TASK-1" } });
  expect(first.state.workflows[0]!.toldNothingLeft).toBe(true);
  expect(owner.views()[0]).not.toHaveProperty("toldNothingLeft");

  // The thread skips the open subtask: still nothing left to run, so nothing more is said.
  await skipNow(owner, first.state.workflows[0]!.nodes, "TASK-1.4");
  await owner.tick();
  expect(messages).toHaveLength(1);

  // Later passes, and a new owner after a restart, say nothing more.
  await owner.tick();
  const second = fakeHost(structuredClone(first.state.workflows), project, { deliver });
  const again = createWorkflowOwner(second.host);
  await again.tick();
  await again.tick();
  expect(messages).toHaveLength(1);

  // A plan change brings a subtask back: the next such moment counts again.
  const retried = started("TASK-1.4", 3, { stage: "build" });
  second.state.workflows = second.state.workflows.map((workflow) => ({
    ...workflow,
    nodes: workflow.nodes.map((entry) => (entry.taskId === "TASK-1.4" ? retried : entry)),
  }));
  await again.tick();
  expect(second.state.workflows[0]!.toldNothingLeft).toBeUndefined();
  expect(messages).toHaveLength(1);
  writeFileSync(
    join(retried.lead!.path, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify({ stage: "done" }),
  );
  // Every subtask is merged or skipped: no pass is waited.
  await again.tick();
  expect(messages).toHaveLength(2);
  expect(messages[1]!.text.split("\n")).toEqual([
    "No subtask of the epic workflow for TASK-1 is left to run: 3 merged, 1 skipped.",
    "This says nothing about the epic's goal. Read the epic's backlog task and check its goal and its acceptance criteria against what was merged.",
    "When the goal is met, finish the epic as your instructions say. When it is not, tell the user what is missing and which subtasks would close the gap, and leave this thread open.",
  ]);
});

test("an archived or ended workflow thread is not told that nothing is left to run", async () => {
  const { project } = makeRepo();
  const messages: string[] = [];
  const deliver: WorkflowOwnerHost["deliver"] = async (_to, text) => {
    messages.push(text);
  };
  const finished = () => [record([{ ...node("TASK-1.2", 1), status: "merged" as const }])];

  const archived = fakeHost(finished(), project, { deliver, isArchived: () => true });
  await createWorkflowOwner(archived.host).tick();
  expect(archived.state.workflows[0]!.toldNothingLeft).toBeUndefined();

  // The thread already ended its own task: it is marked, so it is not looked at again.
  const ended = fakeHost(finished(), project, {
    deliver,
    workspacePath: () => leadWith({ stage: "done", outcome: "completed" }).path,
  });
  await createWorkflowOwner(ended.host).tick();
  expect(ended.state.workflows[0]!.toldNothingLeft).toBe(true);

  // A workflow with no subtask has nothing to finish.
  const empty = fakeHost([record([])], project, { deliver });
  await createWorkflowOwner(empty.host).tick();
  expect(empty.state.workflows[0]!.toldNothingLeft).toBeUndefined();
  expect(messages).toEqual([]);
});
