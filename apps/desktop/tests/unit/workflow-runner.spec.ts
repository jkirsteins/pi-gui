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
import {
  changePlan,
  type PlanChange,
  type WorkflowNode,
  type WorkflowRecord,
  type WorkflowView,
} from "../../contracts/workflows";
import { planShape } from "../../contracts/workflow-order";
import { notificationTarget, threadCards } from "../../contracts/workflow-cards";
import {
  createWorkflowOwner,
  type WorkflowOwnerHost,
} from "../../electron/workflows/app-store-workflows";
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
  expect(saved.error).toContain("pi-gui stopped while starting this lead");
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
    "retry gives it a fresh lead",
  ])
    expect(about("TASK-1.2")).toContain(word);
  expect(about("TASK-1.3")).toContain("pi-gui stopped while starting this lead");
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
  expect(saved.error).toContain("pi-gui stopped while starting this lead");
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
  expect(threadCards(state, ref("wf")).map((card) => card.owner)).toEqual([ref("lead-1")]);
  expect(notificationTarget(state, ref("lead-1"), confirm)).toEqual(ref("wf"));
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

async function retryOf(
  owner: ReturnType<typeof createWorkflowOwner>,
  nodes: readonly WorkflowNode[],
  retry: string[],
) {
  const plan: Omit<PlanChange, "shown"> = {
    satisfied: [],
    drop: [],
    retry,
    seen: Object.fromEntries(nodes.map((entry) => [entry.taskId, entry.status])),
  };
  const changed = changePlan(nodes, plan);
  return owner.changeWorkflow(ref("wf"), {
    ...plan,
    shown: planShape(changed as WorkflowNode[], undefined),
  });
}

test("a retried subtask gets one fresh lead, after its old lead is stopped", async () => {
  const { project } = makeRepo();
  const events: string[] = [];
  const messages: string[] = [];
  const oldLead = leadWith({ stage: "discuss" });
  const fresh: Record<string, { path: string }> = {};
  let leads = 0;
  const overrides: Partial<WorkflowOwnerHost> = {
    stopLeadTree: async (target) => {
      events.push(`stop ${target.sessionId}`);
    },
    startLead: async ({ title }) => {
      leads += 1;
      const taskId = title.split(" ")[0]!;
      events.push(`start ${taskId}`);
      fresh[taskId] = leadWith({ stage: "discuss" });
      return { ref: ref(`new-${leads}`), path: fresh[taskId]!.path };
    },
    deliver: async (to, text) => {
      if (to.sessionId === "wf") messages.push(text);
    },
  };
  const fake = fakeHost(
    [
      record([
        {
          ...node("TASK-1.2", 1),
          status: "running",
          lead: { workspaceId: "ws", sessionId: "lead-1", path: oldLead.path },
        },
        { ...node("TASK-1.3", 2), status: "failed", error: "no space left on device" },
        node("TASK-1.4", 3, ["TASK-1.3"]),
      ]),
    ],
    project,
    overrides,
  );
  const owner = createWorkflowOwner(fake.host);
  expect(await retryOf(owner, fake.state.workflows[0]!.nodes, ["TASK-1.2", "TASK-1.3"])).toEqual({
    saved: true,
  });
  await owner.tick();
  expect(events.slice(0, 1)).toEqual(["stop lead-1"]);
  expect(events.filter((event) => event.startsWith("start")).sort()).toEqual([
    "start TASK-1.2",
    "start TASK-1.3",
  ]);
  let nodes = fake.state.workflows[0]!.nodes;
  expect(nodes.map((entry) => entry.status)).toEqual(["running", "running", "waiting"]);
  expect(nodes[0]!.lead!.sessionId).not.toBe("lead-1");
  expect(nodes[1]!.lead).toBeDefined();
  expect(nodes[2]!.lead).toBeUndefined();

  const done = JSON.stringify({ stage: "done" });
  const write = (path: string) =>
    writeFileSync(join(path, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"), done);
  write(oldLead.path);
  write(fresh["TASK-1.3"]!.path);
  await owner.tick();
  const second = fakeHost(structuredClone(fake.state.workflows), project, overrides);
  await createWorkflowOwner(second.host).tick();
  nodes = second.state.workflows[0]!.nodes;
  expect(nodes[0]).toMatchObject({ status: "running" });
  expect(nodes[0]!.lead!.path).toBe(fresh["TASK-1.2"]!.path);
  expect(nodes[1]!.status).toBe("merged");
  expect(nodes[2]!.lead).toBeDefined();
  expect(messages.filter((text) => text.includes("TASK-1.2"))).toEqual([]);
  expect(leads).toBe(3);
});

test("a retry during a pass is never overwritten", async () => {
  const { project } = makeRepo();
  const stops: string[] = [];
  let starts = 0;
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let waiting = false;
  const closed = started("TASK-1.3", 3, { stage: "done", outcome: "closed" });
  const second = started("TASK-1.2", 2, { stage: "discuss" });
  const fake = fakeHost([record([closed, second])], project, {
    stopLeadTree: async (target) => {
      stops.push(target.sessionId);
    },
    startLead: async () => {
      starts += 1;
      throw new Error("not expected");
    },
    deliver: async (to) => {
      if (to.sessionId !== "wf") return;
      waiting = true;
      await gate;
    },
  });
  const owner = createWorkflowOwner(fake.host);
  const pass = owner.tick();
  while (!waiting) await new Promise((resolve) => setTimeout(resolve, 5));
  writeFileSync(
    join(second.lead!.path, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify({ stage: "done" }),
  );
  const retry = retryOf(owner, fake.state.workflows[0]!.nodes, ["TASK-1.2"]);
  release();
  await pass;
  const result = await retry;
  expect(result.saved).toBe(false);
  expect(!result.saved && result.reason).toContain("changed while the card was open");
  const saved = fake.state.workflows[0]!.nodes.find((entry) => entry.taskId === "TASK-1.2")!;
  expect(saved.status).toBe("merged");
  expect(saved.lead!.sessionId).toBe("lead-TASK-1.2");
  expect(stops).toEqual([]);
  expect(starts).toBe(0);
});
