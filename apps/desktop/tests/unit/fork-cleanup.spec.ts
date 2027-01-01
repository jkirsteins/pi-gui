import { execFile } from "node:child_process";
import { mkdtemp, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import type { CatalogStorage, WorktreeCatalogEntry } from "@pi-gui/catalogs";
import type { SessionRef } from "@pi-gui/session-driver";
import type { ThreadStartRecord } from "../../contracts/thread-start";
import { GitWorktreeManager } from "../../electron/platform/worktrees/worktree-manager";
import { WorktreeTracker } from "../../electron/platform/worktrees/worktree-tracking";
import { forkThread } from "../../electron/workspace/app-store-worktree";

const run = promisify(execFile);
const git = async (cwd: string, ...args: string[]) =>
  (await run("git", ["-C", cwd, ...args])).stdout.trim();

function catalog(): CatalogStorage {
  let entries: WorktreeCatalogEntry[] = [];
  return {
    workspaces: { listWorkspaces: async () => ({ workspaces: [] }) },
    worktrees: {
      listWorktrees: async () => ({ worktrees: entries }),
      getWorktree: async (id: string) => entries.find((entry) => entry.worktreeId === id),
      upsertWorktree: async (next: WorktreeCatalogEntry) => {
        entries = [...entries.filter((entry) => entry.worktreeId !== next.worktreeId), next];
      },
      replaceWorkspaceWorktrees: async (_id: string, next: readonly WorktreeCatalogEntry[]) => {
        entries = [...next];
      },
    },
  } as unknown as CatalogStorage;
}

async function fork(environment: "local" | "worktree", failAt: "transcript" | "publish") {
  const root = await realpath(await mkdtemp(join(tmpdir(), "fork-cleanup-")));
  const repo = join(root, "repo");
  await run("git", ["init", "-q", repo]);
  await git(repo, "config", "user.email", "test@example.com");
  await git(repo, "config", "user.name", "Test");
  await writeFile(join(repo, "seed.txt"), "seed\n");
  await git(repo, "add", "seed.txt");
  await git(repo, "commit", "-qm", "seed");

  const project = { workspaceId: repo, path: repo, displayName: "repo" };
  const archived: SessionRef[] = [];
  let record: ThreadStartRecord | undefined;
  let settled!: () => void;
  const failed = new Promise<void>((resolve) => (settled = resolve));
  const fail = (at: typeof failAt) => {
    if (at === failAt) throw new Error(`${at} failed`);
  };
  const manager = new GitWorktreeManager({ catalogStorage: catalog() });
  const tracker = new WorktreeTracker(
    root,
    (worktree) =>
      manager.removeAppWorktree({
        projectPath: worktree.projectPath,
        path: worktree.path,
        branchName: worktree.branchName,
        force: true,
      }),
    () => undefined,
  );
  const host = {
    initialize: async () => undefined,
    workspaceRefFromState: () => project,
    withErrorHandling: async (work: () => Promise<unknown>) => work(),
    showThreadStart: async () => ({}),
    sessionFromState: () => undefined,
    workspaceState: () => ({ workspaces: [] }),
    runSlowStep: async (_id: string, work: () => Promise<unknown>) => work(),
    extensionFlagsForSession: () => undefined,
    worktreeRoot: join(root, "worktrees"),
    worktreeManager: manager,
    driver: {
      validateForkSession: async () => undefined,
      syncWorkspace: async (path: string) => ({ workspace: { workspaceId: path, path } }),
      forkSession: async (
        _source: SessionRef,
        options: { targetWorkspace: { workspaceId: string }; sessionId: string },
      ) => ({
        snapshot: {
          ref: {
            workspaceId: options.targetWorkspace.workspaceId,
            sessionId: options.sessionId,
          },
          config: {},
        },
      }),
      archiveSession: async (ref: SessionRef) => {
        archived.push(ref);
      },
      closeSession: async () => undefined,
    },
    recordWorktree: (entry: Parameters<WorktreeTracker["record"]>[0]) => tracker.record(entry),
    retireOwnedWorktree: (ref: SessionRef) => tracker.retire(ref),
    ownsTaskFolders: () => false,
    runClosingTurn: async () => undefined,
    beginClosingTurn: () => false,
    noteSessionCreated: () => undefined,
    updateSessionConfig: () => undefined,
    recordExtensionFlags: () => undefined,
    reloadTranscriptFromDriver: async () => fail("transcript"),
    ensureSessionSubscription: async () => fail("publish"),
    refreshState: async () => undefined,
    clearPendingAutoTitle: () => undefined,
    putThreadStart: (next: ThreadStartRecord) => {
      record = next;
      if (next.status === "failed") settled();
    },
  };

  await forkThread(host as never, {
    sourceWorkspaceId: repo,
    sourceSessionId: "source",
    rootWorkspaceId: repo,
    environment,
  });
  await failed;
  await tracker.idle();
  const result = {
    error: record!.error,
    archived: archived.map((ref) => ref.sessionId),
    sessionId: record!.sessionId,
    folder: await stat(record!.workspaceId).then(
      () => true,
      () => false,
    ),
    branches: await git(repo, "branch", "--list", "pi/*"),
    worktrees: (await git(repo, "worktree", "list")).split("\n").length,
    totals: tracker.getTotals(),
  };
  await rm(root, { recursive: true, force: true });
  return result;
}

for (const failAt of ["transcript", "publish"] as const) {
  test(`a worktree fork that fails at the ${failAt} leaves no thread or worktree`, async () => {
    const result = await fork("worktree", failAt);
    expect(result).toMatchObject({
      error: `${failAt} failed`,
      archived: [result.sessionId],
      folder: false,
      branches: "",
      worktrees: 1,
      totals: { created: 1, removed: 1 },
    });
  });

  test(`a local fork that fails at the ${failAt} leaves no thread and keeps the folder`, async () => {
    const result = await fork("local", failAt);
    expect(result).toMatchObject({
      error: `${failAt} failed`,
      archived: [result.sessionId],
      folder: true,
      worktrees: 1,
    });
  });
}
