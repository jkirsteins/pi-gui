import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WorkflowNode, WorkflowRecord } from "../../contracts/workflows";
import type { WorkflowOwnerHost } from "../../electron/workflows/app-store-workflows";

export const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
    cwd,
    encoding: "utf8",
  }).trim();

/** A bare `origin` and a single-branch clone of `main`; every other branch is one commit ahead. */
export function makeRepo(branches: readonly string[] = []) {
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

export function node(taskId: string, ordinal: number, waitsOn: string[] = []): WorkflowNode {
  return { taskId, title: taskId, ordinal, waitsOn, status: "waiting" };
}

export function record(nodes: WorkflowNode[], concurrency = 3): WorkflowRecord {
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

export function fakeHost(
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
    isArchiving: () => false,
    isPaused: () => false,
    isRunning: () => false,
    archiveLead: async () => undefined,
    pendingDialogs: () => [],
    openDialogThreads: () => [],
    decidesPlanChanges: () => false,
    cardRoute: () => undefined,
    appendNote: async () => undefined,
    appendNoteOnce: async () => true,
    appendQuestionRecord: async () => undefined,
    respond: async () => undefined,
    threadTitle: () => "Epic thread",
    startLead: async () => {
      throw new Error("startLead is not expected");
    },
    deliver: async () => undefined,
    publishWorkflows: () => undefined,
    ...overrides,
  };
  return { state, host };
}
