import { execFile } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import { removeWorktree } from "../../electron/workspace/app-store-worktree";
import type { WorkspaceOwnerHost } from "../../electron/workspace/app-store-workspace";

const run = promisify(execFile);

test("an orphan worktree's project root is resolved inside the slow step", async () => {
  const base = await mkdtemp(path.join(os.tmpdir(), "orphan-root-"));
  const repo = path.join(base, "repo");
  const worktreePath = path.join(base, "repo-wt");
  await run("git", ["init", repo]);
  await run("git", [
    "-C",
    repo,
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@t",
    "commit",
    "--allow-empty",
    "-m",
    "init",
  ]);
  await run("git", ["-C", repo, "worktree", "add", worktreePath]);

  let insideStep = false;
  const listed: boolean[] = [];
  const store = {
    initialize: async () => undefined,
    workspaceRefFromState: () => undefined,
    catalogStore: {
      worktrees: {
        getWorktree: async () => ({ kind: "linked", workspaceId: repo, path: worktreePath }),
        listWorktrees: async () => {
          listed.push(insideStep);
          return { worktrees: [] };
        },
      },
      sessions: { listSessions: async () => ({ sessions: [] }) },
    },
    runSlowStep: async <T>(_lane: string, work: () => Promise<T>) => {
      insideStep = true;
      try {
        return await work();
      } finally {
        insideStep = false;
      }
    },
    worktreeManager: { removeWorktree: async () => undefined },
    driver: { closeSession: async () => undefined },
    withErrorHandling: <T>(fn: () => Promise<T>) => fn(),
    workspaceState: () => ({ workspaces: [], selectedWorkspaceId: "", selectedSessionId: "" }),
    refreshState: async () => ({}),
    withError: async () => ({}),
  } as unknown as WorkspaceOwnerHost;

  await removeWorktree(store, { workspaceId: repo, worktreeId: worktreePath });
  expect(listed).toEqual([true]);
});

test("a worktree removal keeps the draft of a thread outside the worktree", async () => {
  const run = async (selectedWorkspaceId: string, selectedSessionId: string) => {
    const options: Record<string, unknown>[] = [];
    const store = {
      initialize: async () => undefined,
      workspaceRefFromState: () => ({ workspaceId: "project", path: "/project" }),
      catalogStore: {
        worktrees: {
          getWorktree: async () => ({
            kind: "linked",
            workspaceId: "project",
            path: "/project-wt",
          }),
        },
        sessions: { listSessions: async () => ({ sessions: [] }) },
      },
      runSlowStep: async <T>(_lane: string, work: () => Promise<T>) => work(),
      worktreeManager: { removeWorktree: async () => undefined },
      driver: { closeSession: async () => undefined },
      withErrorHandling: <T>(fn: () => Promise<T>) => fn(),
      workspaceState: () => ({ workspaces: [], selectedWorkspaceId, selectedSessionId }),
      refreshState: async (refresh: Record<string, unknown>) => {
        options.push(refresh);
        return {};
      },
      withError: async () => ({}),
    } as unknown as WorkspaceOwnerHost;
    await removeWorktree(store, { workspaceId: "project", worktreeId: "/project-wt" });
    return options[0]!;
  };
  expect("composerDraft" in (await run("project", "b"))).toBe(false);
  expect((await run("/project-wt", "a")).composerDraft).toBe("");
});
