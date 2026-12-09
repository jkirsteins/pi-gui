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
