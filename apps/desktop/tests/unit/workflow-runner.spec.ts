import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { WorkflowNode, WorkflowRecord } from "../../contracts/workflows";
import {
  createWorkflowOwner,
  type WorkflowOwnerHost,
} from "../../electron/workflows/app-store-workflows";

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
    cwd,
    encoding: "utf8",
  }).trim();

/** A bare `origin` and a single-branch clone of `main`; every other branch is one commit ahead. */
function makeRepo(branches: readonly string[] = []) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "workflow-runner-")));
  const origin = join(root, "origin.git");
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  const seed = join(root, "seed");
  git(root, "clone", "-q", origin, "seed");
  git(seed, "checkout", "-q", "-b", "main");
  writeFileSync(join(seed, "README.md"), "x\n");
  git(seed, "add", ".");
  git(seed, "commit", "-q", "-m", "init");
  git(seed, "push", "-q", "origin", "main");
  for (const branch of branches) {
    git(seed, "checkout", "-q", "-b", branch, "main");
    writeFileSync(join(seed, `${branch}.txt`), `${branch}\n`);
    git(seed, "add", ".");
    git(seed, "commit", "-q", "-m", branch);
    git(seed, "push", "-q", "origin", branch);
  }
  const project = join(root, "project");
  git(root, "clone", "-q", "--single-branch", "-b", "main", origin, "project");
  return { root, origin, project };
}

function node(taskId: string, ordinal: number, waitsOn: string[] = []): WorkflowNode {
  return { taskId, title: taskId, ordinal, waitsOn, status: "waiting" };
}

function record(nodes: WorkflowNode[], concurrency = 3): WorkflowRecord {
  return {
    id: "w",
    workspaceId: "ws",
    sessionId: "wf",
    projectWorkspaceId: "project",
    parentTask: "TASK-1",
    parentTitle: "Epic",
    concurrency,
    nodes,
  };
}

function fakeHost(
  initial: WorkflowRecord[],
  project: string,
  overrides: Partial<WorkflowOwnerHost> = {},
) {
  const state = { workflows: initial, archived: false };
  const host: WorkflowOwnerHost = {
    workflows: () => state.workflows,
    saveWorkflows: async (next) => {
      state.workflows = [...next];
      await Promise.resolve();
    },
    workspacePath: () => project,
    isArchived: () => state.archived,
    threadTitle: () => "Epic thread",
    startLead: async () => {
      throw new Error("startLead is not expected");
    },
    deliver: async () => undefined,
    ...overrides,
  };
  return { state, host };
}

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
  mkdirSync(join(path, ".pi", "task"), { recursive: true });
  writeFileSync(join(path, ".pi", "task", "state.json"), JSON.stringify(state));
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
  const deliver: WorkflowOwnerHost["deliver"] = (to, text) => {
    if (to.sessionId === "wf") messages.push(text);
    return Promise.resolve();
  };
  const startLead = async () => {
    throw new Error("no worktree");
  };
  const first = fakeHost(
    [
      record([
        started("TASK-1.2", 1, { stage: "done", outcome: "closed", reason: "fixed elsewhere" }),
        { ...node("TASK-1.3", 2), status: "running" },
        node("TASK-1.4", 3),
        node("TASK-1.5", 4, ["TASK-1.2"]),
      ]),
    ],
    project,
    { deliver, startLead },
  );
  const owner = createWorkflowOwner(first.host);
  await owner.tick();
  const nodes = first.state.workflows[0]!.nodes;
  expect(nodes.map((entry) => entry.status)).toEqual(["failed", "failed", "failed", "waiting"]);
  expect(nodes[3]!.lead).toBeUndefined();
  await owner.tick();
  const second = fakeHost(structuredClone(first.state.workflows), project, { deliver, startLead });
  await createWorkflowOwner(second.host).tick();

  await expect.poll(() => messages.length).toBe(3);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(messages).toHaveLength(3);
  const about = (id: string) => messages.find((text) => text.includes(`Subtask ${id} `))!;
  for (const word of [
    "without a merge",
    "closed",
    "fixed elsewhere",
    "TASK-1.5",
    "ask_user",
    "update_epic_plan",
  ])
    expect(about("TASK-1.2")).toContain(word);
  expect(about("TASK-1.3")).toContain("pi-gui stopped while starting this lead");
  expect(about("TASK-1.4")).toContain("no worktree");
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

test("a lead's brief does not hold up the next start", async () => {
  const { project } = makeRepo();
  const messages: string[] = [];
  let leads = 0;
  const fake = fakeHost([record([node("TASK-1.2", 1), node("TASK-1.3", 2)], 2)], project, {
    startLead: async () => {
      leads += 1;
      return { ref: ref(`lead-${leads}`), path: leadWith({ stage: "discuss" }).path };
    },
    deliver: (to, text) => {
      if (to.sessionId === "wf") messages.push(text);
      if (to.sessionId === "lead-1") return new Promise(() => undefined);
      if (to.sessionId === "lead-2") return Promise.reject(new Error("session closed"));
      return Promise.resolve();
    },
  });
  await createWorkflowOwner(fake.host).tick();
  const nodes = fake.state.workflows[0]!.nodes;
  expect(nodes.every((entry) => entry.lead)).toBe(true);
  await expect.poll(() => fake.state.workflows[0]!.nodes[1]!.status).toBe("failed");
  await expect.poll(() => messages.length).toBe(1);
  const saved = fake.state.workflows[0]!.nodes;
  expect(saved[0]!.status).toBe("running");
  expect(saved[1]!.error).toContain("session closed");
  for (const word of ["TASK-1.3", "could not start", "session closed"])
    expect(messages[0]).toContain(word);
});

function writeLeadState(path: string, state: Record<string, unknown>): void {
  writeFileSync(join(path, ".pi", "task", "state.json"), JSON.stringify(state));
}

test("a change saved during a pass is not overwritten", async () => {
  const { project } = makeRepo();
  const messages: string[] = [];
  const a = leadWith({ stage: "build" });
  const b = leadWith({ stage: "build" });
  const newLeads: { path: string }[] = [];
  let rejectFirstBrief: (error: Error) => void = () => undefined;
  const fake = fakeHost(
    [
      record([
        {
          ...node("TASK-1.2", 1),
          status: "running",
          lead: { workspaceId: "ws", sessionId: "lead-a", path: a.path },
        },
        {
          ...node("TASK-1.3", 2),
          status: "failed",
          error: "old",
          lead: { workspaceId: "ws", sessionId: "lead-b", path: b.path },
        },
        node("TASK-1.4", 3),
      ]),
    ],
    project,
    {
      startLead: async () => {
        const lead = leadWith({ stage: "discuss" });
        newLeads.push(lead);
        return { ref: ref(`lead-${newLeads.length}`), path: lead.path };
      },
      deliver: (to, text) => {
        if (to.sessionId === "wf") messages.push(text);
        if (to.sessionId === "lead-1")
          return new Promise((_resolve, reject) => {
            rejectFirstBrief = reject;
          });
        return Promise.resolve();
      },
    },
  );
  const owner = createWorkflowOwner(fake.host);
  await owner.tick();
  const status = (taskId: string) =>
    fake.state.workflows[0]!.nodes.find((entry) => entry.taskId === taskId)!;
  expect(status("TASK-1.4")).toMatchObject({ status: "running", lead: { sessionId: "lead-1" } });

  writeLeadState(a.path, { stage: "done", outcome: "closed" });
  writeLeadState(newLeads[0]!.path, { stage: "done", outcome: "closed" });
  writeLeadState(b.path, { stage: "done", outcome: "completed" });
  const originalSave = fake.host.saveWorkflows;
  let held: () => void = () => undefined;
  let release: () => void = () => undefined;
  const heldPromise = new Promise<void>((resolve) => (held = resolve));
  const releasePromise = new Promise<void>((resolve) => (release = resolve));
  let saves = 0;
  fake.host.saveWorkflows = async (next) => {
    saves += 1;
    const first = saves === 1;
    await originalSave(next);
    if (!first) return;
    held();
    await releasePromise;
  };
  const pass = owner.tick();
  await heldPromise;
  const seen = Object.fromEntries(
    fake.state.workflows[0]!.nodes.map((entry) => [entry.taskId, entry.status]),
  );
  expect(
    await owner.changeWorkflow(ref("wf"), { satisfied: [], retry: ["TASK-1.3"], drop: [], seen }),
  ).toEqual({ saved: true });
  rejectFirstBrief(new Error("runtime disconnected"));
  await expect.poll(() => status("TASK-1.4").status).toBe("failed");
  release();
  await pass;

  expect(status("TASK-1.3")).toMatchObject({ status: "running", lead: { sessionId: "lead-2" } });
  expect(status("TASK-1.4").error).toContain("runtime disconnected");
  await expect
    .poll(() => messages.filter((text) => text.startsWith("Subtask TASK-1.4 ")))
    .toHaveLength(1);
  const about14 = messages.filter((text) => text.startsWith("Subtask TASK-1.4 "));
  expect(about14[0]).toContain("could not start");
  await owner.tick();
  expect(status("TASK-1.3")).toMatchObject({ status: "running", lead: { sessionId: "lead-2" } });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(messages.filter((text) => text.startsWith("Subtask TASK-1.3 "))).toHaveLength(0);
  expect(messages.filter((text) => text.startsWith("Subtask TASK-1.4 "))).toHaveLength(1);
});

test("messages to the workflow thread go one at a time", async () => {
  const { project } = makeRepo();
  const sent: { text: string; release: () => void }[] = [];
  const fake = fakeHost(
    [
      record([
        started("TASK-1.2", 1, { stage: "done", outcome: "closed" }),
        started("TASK-1.3", 2, { stage: "done", outcome: "closed" }),
      ]),
    ],
    project,
    {
      deliver: (to, text) => {
        if (to.sessionId !== "wf") return Promise.resolve();
        return new Promise((resolve) => sent.push({ text, release: () => resolve(undefined) }));
      },
    },
  );
  await createWorkflowOwner(fake.host).tick();
  await expect.poll(() => sent.length).toBe(1);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(sent).toHaveLength(1);
  expect(sent[0]!.text).toContain("Subtask TASK-1.2 ");
  sent[0]!.release();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]!.text).toContain("Subtask TASK-1.3 ");
  sent[1]!.release();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(sent).toHaveLength(2);
});

test("a lead cut off before its first message gets it after a restart", async () => {
  const { project } = makeRepo();
  const briefs: string[] = [];
  const toWorkflow: string[] = [];
  const first = fakeHost([record([node("TASK-1.2", 1)])], project, {
    startLead: async () => ({ ref: ref("lead-1"), path: leadWith({ stage: "discuss" }).path }),
    deliver: (to) => {
      if (to.sessionId === "lead-1") briefs.push("first");
      return new Promise(() => undefined);
    },
  });
  const firstOwner = createWorkflowOwner(first.host);
  await firstOwner.tick();
  await firstOwner.tick();
  expect(briefs).toHaveLength(1);
  expect(first.state.workflows[0]!.nodes[0]!.lead).toMatchObject({ briefPending: true });

  const second = fakeHost(structuredClone(first.state.workflows), project, {
    deliver: async (to) => {
      if (to.sessionId === "lead-1") briefs.push("second");
      if (to.sessionId === "wf") toWorkflow.push("notice");
    },
  });
  const secondOwner = createWorkflowOwner(second.host);
  await secondOwner.tick();
  await expect.poll(() => second.state.workflows[0]!.nodes[0]!.lead?.briefPending).toBeUndefined();
  await secondOwner.tick();
  expect(briefs).toEqual(["first", "second"]);
  expect(second.state.workflows[0]!.nodes[0]).toMatchObject({
    status: "running",
    lead: { sessionId: "lead-1" },
  });
  expect(toWorkflow).toHaveLength(0);
});
