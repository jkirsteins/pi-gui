import { execFile } from "node:child_process";
import {
  chmod,
  mkdtemp,
  mkdir,
  readdir,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import type { CatalogStorage, WorkspaceCatalogEntry, WorktreeCatalogEntry } from "@pi-gui/catalogs";
import type { WorkspaceRef } from "@pi-gui/session-driver";
import { appWorktreeRootMatcher } from "../../electron/platform/worktrees/app-worktree-roots";
import {
  GitWorktreeManager,
  confirmBranchMissing,
  confirmPathMissing,
} from "../../electron/platform/worktrees/worktree-manager";

const execFileAsync = promisify(execFile);

/**
 * Direct unit coverage for the destructive worktree lifecycle logic — the
 * transactional-create rollback, the branch cleanup on removal, and the startup
 * GC prune. Runs in Node (no Electron surface); every git command targets a
 * throwaway repo, never pi-gui itself.
 */

class FakeCatalog {
  private readonly byWorkspace = new Map<string, WorktreeCatalogEntry[]>();

  readonly workspaces = {
    entries: [] as WorkspaceCatalogEntry[],
    listWorkspaces: async () => ({
      workspaces: this.workspaces.entries.map((entry) => ({ ...entry })),
    }),
    upsertWorkspace: async (entry: WorkspaceCatalogEntry) => {
      const index = this.workspaces.entries.findIndex(
        (existing) => existing.workspaceId === entry.workspaceId,
      );
      if (index >= 0) this.workspaces.entries[index] = { ...entry };
      else this.workspaces.entries.push({ ...entry });
    },
  };

  readonly worktrees = {
    listWorktrees: async (workspaceId?: string) => {
      const entries = workspaceId
        ? (this.byWorkspace.get(workspaceId) ?? [])
        : [...this.byWorkspace.values()].flat();
      return { worktrees: entries.map((entry) => ({ ...entry })) };
    },
    getWorktree: async (worktreeId: string) =>
      [...this.byWorkspace.values()].flat().find((entry) => entry.worktreeId === worktreeId),
    upsertWorktree: async (entry: WorktreeCatalogEntry) => {
      const bucket = this.byWorkspace.get(entry.workspaceId) ?? [];
      const next = bucket.filter((existing) => existing.worktreeId !== entry.worktreeId);
      next.push({ ...entry });
      this.byWorkspace.set(entry.workspaceId, next);
    },
    deleteWorktree: async (worktreeId: string) => {
      for (const [workspaceId, bucket] of this.byWorkspace) {
        this.byWorkspace.set(
          workspaceId,
          bucket.filter((entry) => entry.worktreeId !== worktreeId),
        );
      }
    },
    replaceWorkspaceWorktrees: async (
      workspaceId: string,
      entries: readonly WorktreeCatalogEntry[],
    ) => {
      this.byWorkspace.set(
        workspaceId,
        entries.map((entry) => ({ ...entry })),
      );
    },
  };
}

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", ["-C", cwd, ...args]);
  return stdout.trim();
}

async function makeRepo(root: string): Promise<string> {
  const repo = join(root, "repo");
  await mkdir(repo, { recursive: true });
  await git(repo, "init", "-q");
  await git(repo, "config", "user.email", "test@example.com");
  await git(repo, "config", "user.name", "Test");
  await writeFile(join(repo, "seed.txt"), "seed\n");
  await git(repo, "add", "seed.txt");
  await git(repo, "commit", "-qm", "seed");
  return realpath(repo);
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

async function branchExists(repo: string, branch: string): Promise<boolean> {
  const output = await git(repo, "branch", "--list", branch);
  return output.includes(branch);
}

function makeManager(appWorktreeRoot?: string): {
  manager: GitWorktreeManager;
  catalog: FakeCatalog;
} {
  const catalog = new FakeCatalog();
  const manager = new GitWorktreeManager({
    catalogStorage: catalog as unknown as CatalogStorage,
    ...(appWorktreeRoot ? { isAppWorktreePath: appWorktreeRootMatcher(appWorktreeRoot) } : {}),
  });
  return { manager, catalog };
}

test("rolls back a just-created worktree and its branch on failed thread creation", async () => {
  const root = await mkdtemp(join(tmpdir(), "wt-rollback-"));
  try {
    const repo = await makeRepo(root);
    const workspace: WorkspaceRef = { workspaceId: "ws", path: repo, displayName: "repo" };
    const { manager } = makeManager();

    const worktreePath = join(root, "worktrees", "repo", "roll-abc123");
    const branchName = "pi/roll-abc123";
    const created = await manager.createWorktree(workspace, {
      path: worktreePath,
      branchName,
      startPoint: "HEAD",
      displayName: "Roll",
    });
    expect(await pathExists(created.path)).toBe(true);
    expect(await branchExists(repo, branchName)).toBe(true);

    // Simulate the downstream failure path: roll the worktree back.
    await manager.destroyWorktree(workspace, { path: created.path, branchName });

    expect(await pathExists(created.path)).toBe(false);
    expect(await branchExists(repo, branchName)).toBe(false);
    const remaining = await manager.listWorktrees(workspace);
    expect(remaining.worktrees.some((entry) => entry.worktreeId === created.worktreeId)).toBe(
      false,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("removeWorktree deletes the merged pi/* branch but keeps unmerged work", async () => {
  const root = await mkdtemp(join(tmpdir(), "wt-remove-"));
  try {
    const repo = await makeRepo(root);
    const workspace: WorkspaceRef = { workspaceId: "ws", path: repo, displayName: "repo" };
    const { manager } = makeManager();

    const mergedPath = join(root, "worktrees", "repo", "merged-1");
    const merged = await manager.createWorktree(workspace, {
      path: mergedPath,
      branchName: "pi/merged-1",
      startPoint: "HEAD",
    });
    await manager.removeWorktree(workspace, merged.worktreeId);
    expect(await pathExists(merged.path)).toBe(false);
    expect(await branchExists(repo, "pi/merged-1")).toBe(false);

    const unmergedPath = join(root, "worktrees", "repo", "unmerged-1");
    const unmerged = await manager.createWorktree(workspace, {
      path: unmergedPath,
      branchName: "pi/unmerged-1",
      startPoint: "HEAD",
    });
    await writeFile(join(unmerged.path, "work.txt"), "unmerged work\n");
    await git(unmerged.path, "add", "work.txt");
    await git(unmerged.path, "commit", "-qm", "unmerged");
    await manager.removeWorktree(workspace, unmerged.worktreeId, { force: true });
    expect(await pathExists(unmerged.path)).toBe(false);
    // Safe delete must refuse the unmerged branch: leaked branch beats lost commits.
    expect(await branchExists(repo, "pi/unmerged-1")).toBe(true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a new app worktree and its scratch folder keep a running total from the start", async () => {
  const root = await mkdtemp(join(tmpdir(), "wt-totals-"));
  try {
    const repo = await makeRepo(root);
    const workspace: WorkspaceRef = { workspaceId: "ws", path: repo, displayName: "repo" };
    const kept: { path: string; entries: number }[] = [];
    let works = true;
    const manager = new GitWorktreeManager({
      catalogStorage: new FakeCatalog() as unknown as CatalogStorage,
      isAppWorktreePath: appWorktreeRootMatcher(join(root, "worktrees")),
      keepFolderTotal: async (path) => {
        kept.push({ path, entries: (await readdir(path)).length });
        return works;
      },
    });
    const created = await manager.createWorktree(workspace, {
      path: join(root, "worktrees", "repo", "sized-1"),
      branchName: "pi/sized-1",
      startPoint: "HEAD",
    });
    // Each folder is marked while it is empty: the worktree before git fills it.
    expect(kept).toEqual([
      { path: join(root, "worktrees", "repo", "sized-1"), entries: 0 },
      { path: join(root, "scratch", "repo", "sized-1"), entries: 0 },
    ]);
    expect(await pathExists(join(root, "scratch", "repo", "sized-1"))).toBe(true);
    expect(manager.keepsTotals(created.path)).toBe(true);

    // A folder that cannot keep a total is still made, and is not counted as kept.
    works = false;
    const plain = await manager.createWorktree(workspace, {
      path: join(root, "worktrees", "repo", "sized-2"),
      branchName: "pi/sized-2",
      startPoint: "HEAD",
    });
    expect(manager.keepsTotals(plain.path)).toBe(false);

    // A manager that cannot tell which folders are the app's marks none.
    kept.length = 0;
    works = true;
    const unguarded = new GitWorktreeManager({
      catalogStorage: new FakeCatalog() as unknown as CatalogStorage,
      keepFolderTotal: async (path) => {
        kept.push({ path, entries: 0 });
        return true;
      },
    });
    const other = await unguarded.createWorktree(workspace, {
      path: join(root, "worktrees", "repo", "sized-3"),
      branchName: "pi/sized-3",
      startPoint: "HEAD",
    });
    expect(kept).toEqual([]);
    expect(unguarded.keepsTotals(other.path)).toBe(false);
    expect(await pathExists(join(root, "scratch", "repo", "sized-3"))).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("removing an app worktree deletes its scratch folder and no other", async () => {
  const root = await mkdtemp(join(tmpdir(), "wt-scratch-"));
  try {
    const repo = await makeRepo(root);
    const workspace: WorkspaceRef = { workspaceId: "ws", path: repo, displayName: "repo" };
    const { manager } = makeManager(join(root, "worktrees"));
    const created = await manager.createWorktree(workspace, {
      path: join(root, "worktrees", "repo", "done-1"),
      branchName: "pi/done-1",
      startPoint: "HEAD",
    });
    const scratch = join(root, "scratch", "repo", "done-1");
    const other = join(root, "scratch", "repo", "still-open");
    await mkdir(join(scratch, "spike"), { recursive: true });
    await writeFile(join(scratch, "spike", "notes.txt"), "a spike\n");
    await mkdir(other, { recursive: true });

    await manager.removeWorktree(workspace, created.worktreeId);

    expect(await pathExists(created.path)).toBe(false);
    expect(await pathExists(scratch)).toBe(false);
    expect(await pathExists(other)).toBe(true);

    // A manager that cannot tell which folders are the app's deletes no scratch folder.
    const { manager: unguarded } = makeManager();
    const second = await unguarded.createWorktree(workspace, {
      path: join(root, "worktrees", "repo", "done-2"),
      branchName: "pi/done-2",
      startPoint: "HEAD",
    });
    const kept = join(root, "scratch", "repo", "done-2");
    await mkdir(kept, { recursive: true });
    await unguarded.removeWorktree(workspace, second.worktreeId);
    expect(await pathExists(second.path)).toBe(false);
    expect(await pathExists(kept)).toBe(true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("pruneOrphanedWorktrees removes clean merged orphans and fails closed for protected worktrees", async () => {
  const root = await mkdtemp(join(tmpdir(), "wt-prune-"));
  try {
    const repo = await makeRepo(root);
    const workspace: WorkspaceRef = { workspaceId: "ws", path: repo, displayName: "repo" };
    const { manager } = makeManager();
    const worktreeRoot = join(root, "worktrees");

    const referenced = await manager.createWorktree(workspace, {
      path: join(worktreeRoot, "repo", "referenced"),
      branchName: "pi/referenced",
      startPoint: "HEAD",
    });
    const orphan = await manager.createWorktree(workspace, {
      path: join(worktreeRoot, "repo", "orphan"),
      branchName: "pi/orphan",
      startPoint: "HEAD",
    });
    const dirty = await manager.createWorktree(workspace, {
      path: join(worktreeRoot, "repo", "dirty"),
      branchName: "pi/dirty",
      startPoint: "HEAD",
    });
    await writeFile(join(dirty.path, "scratch.txt"), "uncommitted\n");
    const unmerged = await manager.createWorktree(workspace, {
      path: join(worktreeRoot, "repo", "unmerged"),
      branchName: "pi/unmerged",
      startPoint: "HEAD",
    });
    await writeFile(join(unmerged.path, "work.txt"), "committed but unmerged\n");
    await git(unmerged.path, "add", "work.txt");
    await git(unmerged.path, "commit", "-qm", "unmerged work");
    const nonAppPath = join(worktreeRoot, "repo", "non-app");
    await git(repo, "worktree", "add", "-b", "feature/manual", nonAppPath, "HEAD");
    const nonAppId = await realpath(nonAppPath);
    const detachedPath = join(worktreeRoot, "repo", "detached");
    await git(repo, "worktree", "add", "--detach", detachedPath, "HEAD");
    const detachedId = await realpath(detachedPath);
    const ambiguousPath = join(worktreeRoot, "repo", "not-a-worktree");
    await mkdir(ambiguousPath, { recursive: true });
    const ambiguousId = await realpath(ambiguousPath);

    const result = await manager.pruneOrphanedWorktrees({
      worktreeRoot,
      referencedPaths: new Set([await realpath(repo), referenced.worktreeId]),
    });

    expect(await pathExists(orphan.path)).toBe(false);
    expect(await branchExists(repo, "pi/orphan")).toBe(false);
    expect(result.removed).toContain(orphan.worktreeId);

    expect(await pathExists(referenced.path)).toBe(true);
    expect(await pathExists(dirty.path)).toBe(true);
    expect(await branchExists(repo, "pi/dirty")).toBe(true);
    expect(result.skipped).toContain(dirty.worktreeId);

    expect(await pathExists(unmerged.path)).toBe(true);
    expect(await branchExists(repo, "pi/unmerged")).toBe(true);
    expect(result.skipped).toContain(unmerged.worktreeId);

    for (const protectedId of [nonAppId, detachedId, ambiguousId]) {
      expect(await pathExists(protectedId)).toBe(true);
      expect(result.skipped).toContain(protectedId);
    }
    expect(await branchExists(repo, "feature/manual")).toBe(true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("app worktree paths are matched inside the profile root only, even before it exists", async () => {
  const root = await mkdtemp(join(tmpdir(), "wt-roots-"));
  try {
    const isAppWorktreePath = appWorktreeRootMatcher(join(root, "worktrees"));
    expect(await isAppWorktreePath(join(root, "worktrees", "repo", "task-1"))).toBe(true);
    expect(await isAppWorktreePath(join(root, "worktrees"))).toBe(false);
    expect(await isAppWorktreePath(join(root, "worktrees-old", "repo", "task-1"))).toBe(false);
    expect(await isAppWorktreePath(join(root, "worktrees", "..", "repo"))).toBe(false);
    // Git reports resolved paths; a root reached through a symlink must still match.
    await mkdir(join(root, "real", "worktrees", "repo", "task-2"), { recursive: true });
    await symlink(join(root, "real"), join(root, "linked"));
    const throughLink = appWorktreeRootMatcher(join(root, "linked", "worktrees"));
    expect(
      await throughLink(await realpath(join(root, "real", "worktrees", "repo", "task-2"))),
    ).toBe(true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("folders list only the app worktrees they own and never remove the user's own checkouts", async () => {
  const root = await mkdtemp(join(tmpdir(), "wt-owner-"));
  try {
    const repo = await makeRepo(root);
    const userCheckout = join(root, "elsewhere", "feature");
    await mkdir(join(root, "elsewhere"), { recursive: true });
    await git(repo, "worktree", "add", "-b", "feature/mine", userCheckout, "HEAD");
    const main: WorkspaceRef = { workspaceId: "main", path: repo, displayName: "repo" };
    const mine: WorkspaceRef = {
      workspaceId: "mine",
      path: await realpath(userCheckout),
      displayName: "feature",
    };
    const { manager } = makeManager(join(root, "worktrees"));

    const created = await manager.createWorktree(mine, {
      path: join(root, "worktrees", "repo", "task-1"),
      branchName: "pi/task-1",
      startPoint: "HEAD",
    });
    const linkedPaths = async (workspace: WorkspaceRef) =>
      (await manager.refreshWorktrees(workspace)).worktrees
        .filter((entry) => entry.kind === "linked")
        .map((entry) => entry.path);

    // The main checkout sees neither the user's checkout nor the worktree the other folder made.
    expect(await linkedPaths(main)).toEqual([]);
    expect(await linkedPaths(mine)).toEqual([created.path]);

    // Even a checkout no folder has opened, which the catalog does not know, is refused.
    const unopened = join(root, "elsewhere", "unopened");
    await git(repo, "worktree", "add", "-b", "feature/unopened", unopened, "HEAD");
    await expect(manager.removeWorktree(main, unopened)).rejects.toThrow(
      "Only worktrees created by this app can be removed here.",
    );
    expect(await pathExists(unopened)).toBe(true);
    await manager.removeWorktree(mine, created.worktreeId);
    expect(await pathExists(created.path)).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a user's checkout inside the app worktree folder still cannot be removed", async () => {
  const root = await mkdtemp(join(tmpdir(), "wt-managed-user-"));
  try {
    const repo = await makeRepo(root);
    const main: WorkspaceRef = { workspaceId: "main", path: repo, displayName: "repo" };
    const { manager } = makeManager(join(root, "worktrees"));
    const manual = join(root, "worktrees", "repo", "manual");
    await mkdir(join(root, "worktrees", "repo"), { recursive: true });
    await git(repo, "worktree", "add", "-b", "feature/manual", manual, "HEAD");

    await expect(manager.removeWorktree(main, manual)).rejects.toThrow(
      "Only worktrees created by this app can be removed here.",
    );
    expect(await pathExists(manual)).toBe(true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("the folder that creates a worktree keeps it even if another folder listed it first", async () => {
  const root = await mkdtemp(join(tmpdir(), "wt-claim-"));
  try {
    const repo = await makeRepo(root);
    const main: WorkspaceRef = { workspaceId: "main", path: repo, displayName: "repo" };
    const other: WorkspaceRef = {
      workspaceId: "other",
      path: join(root, "other"),
      displayName: "other",
    };
    await git(repo, "worktree", "add", "-b", "feature/other", other.path, "HEAD");
    const { manager } = makeManager(join(root, "worktrees"));
    const created = join(root, "worktrees", "repo", "task-1");
    await mkdir(dirname(created), { recursive: true });
    await git(repo, "worktree", "add", "-b", "pi/task-1", created, "HEAD");
    const createdPath = await realpath(created);

    // Another folder refreshes between `git worktree add` and the creator's refresh.
    await manager.refreshWorktrees({ ...other, path: await realpath(other.path) });
    expect((await manager.listWorktrees(other)).worktrees.map((entry) => entry.path)).toContain(
      createdPath,
    );

    const claimed = await manager.refreshWorktrees(main, { claimPath: createdPath });
    expect(claimed.worktrees.map((entry) => entry.path)).toContain(createdPath);
    expect((await manager.listWorktrees(other)).worktrees.map((entry) => entry.path)).not.toContain(
      createdPath,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("removal is confirmed only by a missing ref and a missing folder", async () => {
  const root = await mkdtemp(join(tmpdir(), "wt-confirm-"));
  const locked = join(root, "locked");
  try {
    const repo = await makeRepo(root);
    await execFileAsync("git", ["branch", "pi/here"], { cwd: repo });
    expect(await confirmBranchMissing(repo, "pi/here")).toBe(false);
    expect(await confirmBranchMissing(repo, "pi/absent")).toBe(true);
    expect(await confirmPathMissing(repo)).toBe(false);
    expect(await confirmPathMissing(join(root, "absent"))).toBe(true);

    await mkdir(join(locked, "inside"), { recursive: true });
    await chmod(locked, 0o000);
    await expect(confirmPathMissing(join(locked, "inside"))).rejects.toThrow();

    await rm(repo, { recursive: true, force: true });
    await expect(confirmBranchMissing(repo, "pi/here")).rejects.toThrow();
  } finally {
    await chmod(locked, 0o755).catch(() => undefined);
    await rm(root, { recursive: true, force: true });
  }
});

test("a broken or dangling branch ref is not read as missing", async () => {
  const root = await mkdtemp(join(tmpdir(), "wt-broken-ref-"));
  try {
    const repo = await makeRepo(root);
    await mkdir(join(repo, ".git", "refs", "heads", "pi"), { recursive: true });
    await writeFile(join(repo, ".git", "refs", "heads", "pi", "bad"), "garbage\n");
    await writeFile(join(repo, ".git", "refs", "heads", "pi", "sym"), "ref: refs/heads/nowhere\n");
    await expect(confirmBranchMissing(repo, "pi/bad")).rejects.toThrow();
    await expect(confirmBranchMissing(repo, "pi/sym")).rejects.toThrow();
    expect(await confirmBranchMissing(repo, "pi/none")).toBe(true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a forced removal ties the saved entry even when the branch cannot be deleted", async () => {
  const root = await mkdtemp(join(tmpdir(), "wt-tie-"));
  try {
    const repo = await makeRepo(root);
    const owner = join(root, "owner");
    const second = join(root, "second");
    await git(repo, "worktree", "add", "-b", "pi/owner", owner);
    await git(repo, "worktree", "add", "--force", second, "pi/owner");
    const ownerPath = await realpath(owner);
    const { manager, catalog } = makeManager();
    catalog.workspaces.entries.push({
      workspaceId: ownerPath,
      path: ownerPath,
      displayName: "owner",
      lastOpenedAt: new Date().toISOString(),
      sortOrder: 0,
    });

    await expect(
      manager.removeAppWorktree({
        projectPath: repo,
        path: ownerPath,
        branchName: "pi/owner",
        force: true,
      }),
    ).rejects.toThrow(/Branch pi\/owner still exists/);
    expect(await pathExists(ownerPath)).toBe(false);
    expect(catalog.workspaces.entries[0]?.removedWorktreeOf).toBe(repo);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a worktree that git makes and then fails on leaves nothing behind", async () => {
  const root = await mkdtemp(join(tmpdir(), "wt-hook-"));
  try {
    const repo = await makeRepo(root);
    const workspace: WorkspaceRef = { workspaceId: "ws", path: repo, displayName: "repo" };
    const { manager } = makeManager();
    const hook = join(repo, ".git", "hooks", "post-checkout");
    await writeFile(hook, "#!/bin/sh\nexit 1\n");
    await chmod(hook, 0o755);

    const worktreePath = join(root, "worktrees", "repo", "hook-abc123");
    const input = { path: worktreePath, branchName: "pi/hook-abc123", startPoint: "HEAD" };
    await expect(manager.createWorktree(workspace, input)).rejects.toThrow();
    expect(await pathExists(worktreePath)).toBe(false);
    expect(await branchExists(repo, "pi/hook-abc123")).toBe(false);
    expect(await git(repo, "worktree", "list")).not.toContain("hook-abc123");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a failed creation removes nothing that another creator made", async () => {
  const root = await mkdtemp(join(tmpdir(), "wt-race-"));
  const realPath = process.env.PATH;
  try {
    const repo = await makeRepo(root);
    const workspace: WorkspaceRef = { workspaceId: "ws", path: repo, displayName: "repo" };
    const { manager } = makeManager();
    const realGit = (await execFileAsync("which", ["git"])).stdout.trim();
    const shims = join(root, "shims");
    await mkdir(shims);
    // Another creator runs just before the call's own `worktree add`.
    const otherRunsFirst = async (other: string) => {
      await writeFile(
        join(shims, "git"),
        `#!/bin/sh\ncase "$*" in *"worktree add"*) PATH="${realPath}"; ${other};; esac\nexec "${realGit}" "$@"\n`,
      );
      await chmod(join(shims, "git"), 0o755);
    };

    // It owns the branch and the folder already.
    const owned = join(root, "worktrees", "owned");
    await git(repo, "worktree", "add", "-q", "-b", "pi/owned", owned);
    await writeFile(join(owned, "untracked.txt"), "theirs\n");
    for (const input of [
      { path: join(root, "worktrees", "new"), branchName: "pi/owned" },
      { path: owned, branchName: "pi/new" },
    ]) {
      await expect(manager.createWorktree(workspace, input)).rejects.toThrow();
    }
    expect(await pathExists(join(root, "worktrees", "new"))).toBe(false);
    expect(await branchExists(repo, "pi/new")).toBe(false);
    expect(await pathExists(join(owned, "untracked.txt"))).toBe(true);
    expect(await branchExists(repo, "pi/owned")).toBe(true);

    // It takes the folder after the claim.
    const taken = join(root, "worktrees", "taken");
    await otherRunsFirst(
      `"${realGit}" -C "${repo}" worktree add -q -b pi/theirs "${taken}" && echo theirs > "${taken}/untracked.txt"`,
    );
    process.env.PATH = `${shims}:${realPath}`;
    await expect(
      manager.createWorktree(workspace, { path: taken, branchName: "pi/ours" }),
    ).rejects.toThrow();
    expect(await pathExists(join(taken, "untracked.txt"))).toBe(true);
    expect(await branchExists(repo, "pi/theirs")).toBe(true);
    expect(await branchExists(repo, "pi/ours")).toBe(false);
  } finally {
    process.env.PATH = realPath;
    await rm(root, { recursive: true, force: true });
  }
});
