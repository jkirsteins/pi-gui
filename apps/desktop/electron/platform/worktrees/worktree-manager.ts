import { execFile } from "node:child_process";
import { mkdir, readdir, realpath, rm, rmdir, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve, sep } from "node:path";
import { promisify } from "node:util";
import type {
  CatalogStorage,
  WorktreeCatalogEntry,
  WorktreeCatalogSnapshot,
} from "@pi-gui/catalogs";
import type { WorkspaceRef } from "@pi-gui/session-driver";
import { scratchDirOf } from "../../../../../plugins/lifecycle/src/scratch";
import { keepFolderTotal } from "./folder-totals";

const execFileAsync = promisify(execFile);

export interface GitWorktreeManagerOptions {
  readonly catalogStorage: CatalogStorage;
  /**
   * Which linked worktrees the app created and may list or remove. Others are
   * the user's own checkouts and are left out of every folder's worktree list.
   * Defaults to every linked worktree.
   */
  readonly isAppWorktreePath?: (path: string) => Promise<boolean>;
  /** Marks an empty folder to keep a running total of its size. Defaults to the system's way. */
  readonly keepFolderTotal?: (path: string) => Promise<boolean>;
}

export interface CreateWorktreeOptions {
  readonly path: string;
  readonly branchName?: string;
  readonly startPoint?: string;
  readonly displayName?: string;
}

interface RemoveWorktreeOptions {
  readonly force?: boolean;
  readonly projectPath?: string;
}

export interface RemoveAppWorktreeInput {
  /** Path of the project workspace the worktree was made from. The saved entry is tied to it. */
  readonly projectPath: string;
  /** A folder of the project's repository where git runs. Defaults to projectPath. */
  readonly gitPath?: string;
  readonly path: string;
  readonly branchName?: string;
  /** true: double force and `branch -D`, whatever work is held. false: plain removal and `branch -d`. */
  readonly force: boolean;
  /** With force false: pass a single `--force` so a dirty worktree goes, but keep `branch -d`. */
  readonly forceDirty?: boolean;
}

export interface DestroyCreatedWorktreeInput {
  readonly path: string;
  readonly branchName?: string;
}

export interface PruneOrphanedWorktreesInput {
  /** Absolute, profile-owned root under which the app creates its worktrees. */
  readonly worktreeRoot: string;
  /** Canonicalized worktree/workspace paths that must never be pruned. */
  readonly referencedPaths: ReadonlySet<string>;
}

export interface PruneOrphanedWorktreesResult {
  readonly removed: readonly string[];
  readonly skipped: readonly string[];
}

export interface GitWorkspaceInspection {
  readonly canonicalPath: string;
  readonly commonDir: string;
}

export class GitWorktreeManager {
  private readonly totalsKept = new Set<string>();

  constructor(private readonly options: GitWorktreeManagerOptions) {}

  async listWorktrees(workspace: WorkspaceRef): Promise<WorktreeCatalogSnapshot> {
    return this.options.catalogStorage.worktrees.listWorktrees(workspace.workspaceId);
  }

  /**
   * Rebuild one folder's worktree rows. Refreshes run one at a time so two
   * folders never both claim the same app worktree. `claimPath` hands a
   * worktree the folder just created to that folder, whoever listed it first.
   */
  async refreshWorktrees(
    workspace: WorkspaceRef,
    options: { readonly claimPath?: string } = {},
  ): Promise<WorktreeCatalogSnapshot> {
    const run = this.refreshQueue.then(() => this.refreshWorktreesNow(workspace, options));
    this.refreshQueue = run.catch(() => undefined);
    return run;
  }

  private refreshQueue: Promise<unknown> = Promise.resolve();

  private async refreshWorktreesNow(
    workspace: WorkspaceRef,
    options: { readonly claimPath?: string },
  ): Promise<WorktreeCatalogSnapshot> {
    const repoRoot = await resolveRepositoryRoot(workspace.path);
    if (options.claimPath) {
      await this.releaseClaimsElsewhere(workspace.workspaceId, options.claimPath);
    }
    const existing = await this.options.catalogStorage.worktrees.listWorktrees(
      workspace.workspaceId,
    );
    const discovered = await this.ownLinkedWorktrees(
      workspace,
      await listGitWorktrees(repoRoot, workspace, existing.worktrees),
    );
    await this.options.catalogStorage.worktrees.replaceWorkspaceWorktrees(
      workspace.workspaceId,
      discovered,
    );
    return { worktrees: discovered.map((entry) => ({ ...entry })) };
  }

  private async releaseClaimsElsewhere(workspaceId: string, path: string): Promise<void> {
    const catalog = await this.options.catalogStorage.worktrees.listWorktrees();
    const claimants = new Set(
      catalog.worktrees
        .filter((entry) => entry.path === path && entry.workspaceId !== workspaceId)
        .map((entry) => entry.workspaceId),
    );
    for (const claimant of claimants) {
      await this.options.catalogStorage.worktrees.replaceWorkspaceWorktrees(
        claimant,
        catalog.worktrees.filter((entry) => entry.workspaceId === claimant && entry.path !== path),
      );
    }
  }

  /**
   * Keep the workspace's own row and the app worktrees no other folder has
   * claimed, so each app worktree nests under exactly one folder.
   */
  private async ownLinkedWorktrees(
    workspace: WorkspaceRef,
    discovered: readonly WorktreeCatalogEntry[],
  ): Promise<WorktreeCatalogEntry[]> {
    const catalog = await this.options.catalogStorage.worktrees.listWorktrees();
    const claimedElsewhere = new Set(
      catalog.worktrees
        .filter((entry) => entry.kind === "linked" && entry.workspaceId !== workspace.workspaceId)
        .map((entry) => entry.path),
    );
    const isAppWorktreePath = this.options.isAppWorktreePath;
    const owned: WorktreeCatalogEntry[] = [];
    for (const entry of discovered) {
      if (
        entry.kind === "primary" ||
        (!claimedElsewhere.has(entry.path) &&
          (!isAppWorktreePath || (await isAppWorktreePath(entry.path))))
      ) {
        owned.push(entry);
      }
    }
    return owned;
  }

  async inspectWorkspace(workspace: WorkspaceRef): Promise<GitWorkspaceInspection> {
    return inspectGitWorkspace(workspace.path);
  }

  async createWorktree(
    workspace: WorkspaceRef,
    input: CreateWorktreeOptions,
  ): Promise<WorktreeCatalogEntry> {
    const repoRoot = await resolveRepositoryRoot(workspace.path);
    const normalizedPath = input.path.trim();
    if (!normalizedPath) {
      throw new Error("Worktree path cannot be empty.");
    }
    const worktreePath = resolve(normalizedPath);

    await mkdir(dirname(worktreePath), { recursive: true });
    // Claim the folder and the branch: each fails when it exists, so a rollback takes only
    // what this call made.
    await mkdir(worktreePath);
    await this.keepTotals(worktreePath);
    const branch = input.branchName;
    const startPoint = input.startPoint?.trim() || "HEAD";
    if (branch) {
      try {
        await runGit(["-C", repoRoot, "branch", branch, startPoint]);
      } catch (error) {
        await rmdir(worktreePath).catch(() => undefined);
        await this.dropEmptyScratch(worktreePath);
        throw error;
      }
    }

    try {
      // A failing post-checkout hook fails the command after the checkout is made.
      await runGit(["-C", repoRoot, "worktree", "add", worktreePath, branch ?? startPoint]);
      return await this.catalogCreatedWorktree(workspace, worktreePath, input.displayName);
    } catch (error) {
      await this.releaseClaims(workspace, repoRoot, await canonicalPath(worktreePath), branch);
      await this.dropEmptyScratch(worktreePath);
      await this.refreshWorktrees(workspace).catch(() => undefined);
      throw error;
    }
  }

  /** Removes what a failed `createWorktree` claimed. Never throws. */
  private async releaseClaims(
    workspace: WorkspaceRef,
    repoRoot: string,
    path: string,
    branch: string | undefined,
  ) {
    // Another creator may have used the claimed folder: a checkout is ours only on our branch.
    const checkout = (await confirmPathMissing(join(path, ".git")).catch(() => true))
      ? undefined
      : await inspectLinkedWorktree(path).catch(() => undefined);
    if (checkout && checkout.branchName === branch) {
      await this.removeAppWorktree({
        projectPath: workspace.path,
        path,
        branchName: branch,
        force: Boolean(branch?.startsWith("pi/")),
        forceDirty: true,
      }).catch(() => undefined);
    } else {
      await rmdir(path).catch(() => undefined);
    }
    // Git refuses to delete a branch that a checkout still has.
    if (branch) await runGit(["-C", repoRoot, "branch", "-D", branch]).catch(() => undefined);
  }

  private async catalogCreatedWorktree(
    workspace: WorkspaceRef,
    worktreePath: string,
    displayName: string | undefined,
  ): Promise<WorktreeCatalogEntry> {
    const canonicalWorktreePath = await canonicalPath(worktreePath);
    const snapshot = await this.refreshWorktrees(workspace, { claimPath: canonicalWorktreePath });
    const created = snapshot.worktrees.find((entry) => entry.worktreeId === canonicalWorktreePath);
    if (!created) {
      throw new Error(
        `Worktree ${canonicalWorktreePath} was created but is missing from the catalog.`,
      );
    }
    if (displayName?.trim()) {
      const next = { ...created, displayName: displayName.trim() };
      await this.options.catalogStorage.worktrees.upsertWorktree(next);
      return next;
    }
    return created;
  }

  async removeWorktree(
    workspace: WorkspaceRef,
    worktreeId: string,
    options: RemoveWorktreeOptions = {},
  ): Promise<void> {
    const resolvedId = await canonicalPath(worktreeId);
    const existing = await this.options.catalogStorage.worktrees.getWorktree(resolvedId);
    const targetPath = await canonicalPath(existing?.path ? existing.path : resolvedId);
    if (
      existing?.kind === "primary" ||
      (!existing && targetPath === (await canonicalPath(workspace.path)))
    ) {
      throw new Error("The primary workspace cannot be removed as a git worktree.");
    }
    if (this.options.isAppWorktreePath && !(await this.isRemovableAppWorktree(targetPath))) {
      throw new Error("Only worktrees created by this app can be removed here.");
    }

    await this.removeAppWorktree({
      projectPath: options.projectPath ?? workspace.path,
      gitPath: workspace.path,
      path: targetPath,
      branchName: existing?.branchName,
      force: false,
      forceDirty: options.force ?? false,
    });
    await this.refreshWorktrees(workspace);
  }

  /** A creation that failed takes back the scratch folder it made, when nothing is in it. */
  private async dropEmptyScratch(worktreePath: string): Promise<void> {
    const scratch = (await this.options.isAppWorktreePath?.(worktreePath))
      ? scratchDirOf(worktreePath)
      : undefined;
    if (scratch) await rmdir(scratch).catch(() => undefined);
  }

  /** Whether this worktree and its scratch folder were marked, at creation, to keep a running total. */
  keepsTotals(path: string): boolean {
    return this.totalsKept.has(path);
  }

  /**
   * The size of a folder can be read at once only when the file system kept a running total from
   * the time the folder was empty. So an app worktree and its scratch folder are marked here,
   * before git or an agent puts anything in them.
   */
  private async keepTotals(worktreePath: string): Promise<void> {
    if (!(await this.options.isAppWorktreePath?.(worktreePath))) return;
    const keep = this.options.keepFolderTotal ?? keepFolderTotal;
    const scratch = scratchDirOf(worktreePath);
    const marked = [await keep(worktreePath)];
    if (scratch) {
      const made = await mkdir(scratch, { recursive: true }).then(
        () => true,
        () => false,
      );
      marked.push(made && (await keep(scratch)));
    }
    if (marked.every(Boolean)) this.totalsKept.add(await canonicalPath(worktreePath));
  }

  /**
   * Location alone does not prove pi-gui made a checkout, so removal also needs
   * the `pi/*` branch every app worktree is created on (as the startup prune does).
   */
  private async isRemovableAppWorktree(path: string): Promise<boolean> {
    if (!(await this.options.isAppWorktreePath?.(path))) {
      return false;
    }
    const info = await inspectLinkedWorktree(path).catch(() => undefined);
    return Boolean(info?.branchName?.startsWith("pi/"));
  }

  /**
   * The one place that runs `git worktree remove`. Removes the folder and the `pi/*` branch, then
   * records the project on the folder's saved entry so its threads stay under that project.
   * `force` removes whatever work the worktree holds (`--force --force`, `branch -D`) and succeeds
   * only when the folder and the branch are both gone; without it git refuses a dirty worktree and
   * an unmerged branch is kept. Never touches a remote or a session file.
   */
  async removeAppWorktree(input: RemoveAppWorktreeInput): Promise<void> {
    const targetPath = await canonicalPath(input.path);
    if (this.options.isAppWorktreePath && !(await this.options.isAppWorktreePath(targetPath))) {
      throw new Error("Only worktrees created by this app can be removed here.");
    }
    const piBranch = input.branchName?.startsWith("pi/") ? input.branchName : undefined;
    if (input.force && !piBranch) {
      throw new Error("Only pi/* branches can be removed here.");
    }
    const repoRoot = await resolveRepositoryRoot(input.gitPath ?? input.projectPath);
    try {
      await runGit([
        "-C",
        repoRoot,
        "worktree",
        "remove",
        ...(input.force ? ["--force", "--force"] : input.forceDirty ? ["--force"] : []),
        targetPath,
      ]);
    } catch (error) {
      if (!(await confirmPathMissing(targetPath))) {
        throw error;
      }
    }
    await runGit(["-C", repoRoot, "worktree", "prune"]).catch(() => undefined);
    if (piBranch) {
      if (input.force) {
        await runGit(["-C", repoRoot, "branch", "-D", piBranch]).catch(() => undefined);
      } else {
        await deleteAppWorktreeBranch(repoRoot, piBranch);
      }
    }
    if (!(await confirmPathMissing(targetPath))) {
      throw new Error(`Worktree folder ${targetPath} still exists.`);
    }
    // The task's spikes and clones live outside the worktree; they go with it. Only for a path the
    // app's own check accepted above: the scratch path is worked out from the worktree path alone.
    const scratch = this.options.isAppWorktreePath ? scratchDirOf(targetPath) : undefined;
    if (scratch) {
      await removeTree(scratch).catch((error: unknown) =>
        console.warn(`pi-gui: kept the scratch folder ${scratch}:`, error),
      );
    }
    await this.tieRemovedWorktreeEntry(targetPath, input.projectPath);
    if (input.force && piBranch && !(await confirmBranchMissing(repoRoot, piBranch))) {
      throw new Error(`Branch ${piBranch} still exists.`);
    }
  }

  private async tieRemovedWorktreeEntry(path: string, projectPath: string): Promise<void> {
    const { workspaces } = await this.options.catalogStorage.workspaces.listWorkspaces();
    let entry: (typeof workspaces)[number] | undefined;
    for (const candidate of workspaces) {
      if ((await canonicalPath(candidate.path)) === path) {
        entry = candidate;
        break;
      }
    }
    if (entry && entry.removedWorktreeOf !== projectPath) {
      await this.options.catalogStorage.workspaces.upsertWorkspace({
        ...entry,
        removedWorktreeOf: projectPath,
      });
    }
  }

  /**
   * Roll back a worktree that this app just created (fix: transactional thread
   * creation). Force-removes the worktree and deletes its branch — both are
   * brand-new artifacts owned by the failed call, so nothing pre-existing is
   * touched. Best-effort: never throws.
   */
  async destroyWorktree(
    workspace: WorkspaceRef,
    input: DestroyCreatedWorktreeInput,
  ): Promise<void> {
    try {
      await this.removeAppWorktree({
        projectPath: workspace.path,
        path: input.path,
        branchName: input.branchName,
        force: true,
      });
    } catch {
      // The worktree may not have been fully materialized; there is nothing more to roll back.
    }
    await this.refreshWorktrees(workspace).catch(() => undefined);
  }

  /**
   * Startup reconcile pass: remove git worktrees under the app's worktree root
   * that no longer have a catalog/session reference. Only merged `pi/*` branches
   * are eligible. Never force-removes a dirty worktree (a non-`--force`
   * `git worktree remove` refuses when the tree is modified), so user work is
   * never destroyed — protected worktrees are skipped and reported instead.
   */
  async pruneOrphanedWorktrees(
    input: PruneOrphanedWorktreesInput,
  ): Promise<PruneOrphanedWorktreesResult> {
    const worktreeRoot = await canonicalPath(input.worktreeRoot);
    const removed: string[] = [];
    const skipped: string[] = [];

    const candidates = await listAppWorktreeCandidates(worktreeRoot);
    for (const candidatePath of candidates) {
      if (input.referencedPaths.has(candidatePath)) {
        continue;
      }
      let repoRoot: string;
      let branchName: string | undefined;
      try {
        const info = await inspectLinkedWorktree(candidatePath);
        if (!info) {
          skipped.push(candidatePath);
          continue;
        }
        repoRoot = info.repoRoot;
        branchName = info.branchName;
      } catch {
        skipped.push(candidatePath);
        continue;
      }

      if (!branchName?.startsWith("pi/") || !(await isBranchMergedIntoHead(repoRoot, branchName))) {
        skipped.push(candidatePath);
        continue;
      }

      try {
        // No force: git refuses to remove a dirty worktree, protecting user work.
        await this.removeAppWorktree({
          projectPath: repoRoot,
          path: candidatePath,
          branchName,
          force: false,
        });
        removed.push(candidatePath);
      } catch (error) {
        skipped.push(candidatePath);
        console.warn(`pi-gui: kept orphaned worktree ${candidatePath}: ${errorMessage(error)}`);
      }
    }

    return { removed, skipped };
  }
}

/**
 * Delete an app-created worktree branch after its worktree was removed. Only
 * touches `pi/*` branches, and uses the safe `git branch -d` (refuses to delete
 * unmerged work) so a leaked branch is preferred over lost commits.
 */
async function deleteAppWorktreeBranch(
  repoRoot: string,
  branchName: string | undefined,
): Promise<void> {
  if (!branchName || !branchName.startsWith("pi/")) {
    return;
  }
  try {
    await runGit(["-C", repoRoot, "branch", "-d", branchName]);
  } catch (error) {
    console.warn(
      `pi-gui: kept branch ${branchName} after worktree removal: ${errorMessage(error)}`,
    );
  }
}

async function isBranchMergedIntoHead(repoRoot: string, branchName: string): Promise<boolean> {
  try {
    await runGit([
      "-C",
      repoRoot,
      "merge-base",
      "--is-ancestor",
      `refs/heads/${branchName}`,
      "HEAD",
    ]);
    return true;
  } catch {
    return false;
  }
}

async function listAppWorktreeCandidates(worktreeRoot: string): Promise<readonly string[]> {
  // Layout: <worktreeRoot>/<repoName>/<folder>
  let repoDirs: string[];
  try {
    repoDirs = (await readdir(worktreeRoot, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
  const candidates: string[] = [];
  for (const repoDir of repoDirs) {
    let folders: string[];
    try {
      folders = (await readdir(join(worktreeRoot, repoDir), { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name);
    } catch {
      continue;
    }
    for (const folder of folders) {
      candidates.push(await canonicalPath(join(worktreeRoot, repoDir, folder)));
    }
  }
  return candidates;
}

async function inspectLinkedWorktree(
  worktreePath: string,
): Promise<{ readonly repoRoot: string; readonly branchName?: string } | undefined> {
  const output = await runGit(["-C", worktreePath, "worktree", "list", "--porcelain"]);
  const blocks = output.split(/\n\s*\n/).filter((block) => block.trim());
  let repoRoot: string | undefined;
  let branchName: string | undefined;
  for (const block of blocks) {
    const lines = block.split(/\r?\n/).map((line) => line.trim());
    const worktreeLine = lines.find((line) => line.startsWith("worktree "));
    if (!worktreeLine) {
      continue;
    }
    const entryPath = await canonicalPath(worktreeLine.slice("worktree ".length).trim());
    if (repoRoot === undefined) {
      repoRoot = entryPath; // first entry is the main worktree
    }
    if (entryPath === worktreePath) {
      const branchLine = lines.find((line) => line.startsWith("branch "));
      if (branchLine) {
        branchName = normalizeBranchName(branchLine.slice("branch ".length).trim());
      }
    }
  }
  if (!repoRoot || repoRoot === worktreePath) {
    return undefined; // not a linked worktree
  }
  return { repoRoot, ...(branchName ? { branchName } : {}) };
}

/** True only when the path is confirmed absent (ENOENT); any other error is rethrown. */
/**
 * Deletes a folder with everything in it. Electron's own file calls treat an `.asar` file as a
 * folder and cannot delete it, so inside Electron this uses the file module Electron left alone.
 */
async function removeTree(path: string): Promise<void> {
  const remove = process.versions.electron
    ? (createRequire(__filename)("original-fs") as typeof import("node:fs")).promises.rm
    : rm;
  await remove(path, { recursive: true, force: true });
}

export async function confirmPathMissing(path: string): Promise<boolean> {
  try {
    await stat(path);
    return false;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return true;
    throw error;
  }
}

/** True only when git reports the branch ref missing (exit 1, nothing on stderr); any other failure is rethrown. */
export async function confirmBranchMissing(repoRoot: string, branchName: string): Promise<boolean> {
  try {
    await runGit(["-C", repoRoot, "rev-parse", "--verify", "--quiet", `refs/heads/${branchName}`]);
    return false;
  } catch (error) {
    const stderr = String((error as { stderr?: unknown }).stderr ?? "").trim();
    if ((error as { code?: unknown }).code === 1 && stderr === "") return true;
    throw error;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function resolveRepositoryRoot(workspacePath: string): Promise<string> {
  const output = await runGit(["-C", workspacePath, "rev-parse", "--show-toplevel"]);
  return canonicalPath(output.trim());
}

/**
 * The checkout a linked worktree was made from. Git does not record it when the git directory
 * lives elsewhere (`--separate-git-dir`), so candidates (catalog paths, then the first entry of
 * `git worktree list`) are accepted only if they are a work tree of the same repository.
 */
export async function resolveWorktreeProjectRoot(
  worktreePath: string,
  candidatePaths: readonly string[] = [],
): Promise<string> {
  const commonDirOf = async (path: string) =>
    canonicalPath(
      (
        await runGit(["-C", path, "rev-parse", "--path-format=absolute", "--git-common-dir"])
      ).trim(),
    );
  const wantedCommonDir = await commonDirOf(worktreePath);
  const listed = (await runGit(["-C", worktreePath, "worktree", "list", "--porcelain"]))
    .split("\n")
    .find((line) => line.startsWith("worktree "))
    ?.slice("worktree ".length)
    .trim();
  for (const candidate of [...candidatePaths, ...(listed ? [listed] : [])]) {
    try {
      const root = await resolveRepositoryRoot(candidate);
      if ((await commonDirOf(root)) === wantedCommonDir) {
        return root;
      }
    } catch {
      // Not a work tree of this repository; try the next candidate.
    }
  }
  throw new Error(`Cannot find the project checkout of worktree ${worktreePath}.`);
}

async function inspectGitWorkspace(workspacePath: string): Promise<GitWorkspaceInspection> {
  const canonicalPathValue = await canonicalPath(workspacePath);
  const commonDirPath = (
    await runGit(["-C", workspacePath, "rev-parse", "--path-format=absolute", "--git-common-dir"])
  ).trim();

  return {
    canonicalPath: canonicalPathValue,
    commonDir: await canonicalPath(commonDirPath),
  };
}

async function listGitWorktrees(
  repoRoot: string,
  workspace: WorkspaceRef,
  existingEntries: readonly WorktreeCatalogEntry[],
): Promise<WorktreeCatalogEntry[]> {
  const output = await runGit(["-C", repoRoot, "worktree", "list", "--porcelain"]);
  const existing = new Map(existingEntries.map((entry) => [entry.worktreeId, entry]));
  const discovered = new Map<string, WorktreeCatalogEntry>();

  for (const block of output.split(/\n\s*\n/)) {
    const entry = await parseWorktreeBlock(block, workspace, existing);
    if (entry) {
      discovered.set(entry.worktreeId, mergeWorktreeEntry(entry, existing.get(entry.worktreeId)));
    }
  }

  const workspacePath = await canonicalPath(workspace.path);
  if (!discovered.has(workspacePath)) {
    const primaryPath = workspacePath;
    // A folder inside a checkout has the checkout's branch: the longest containing entry gives it.
    const containing = [...discovered.values()]
      .filter((entry) => primaryPath.startsWith(entry.path + sep))
      .sort((left, right) => right.path.length - left.path.length)[0];
    discovered.set(
      primaryPath,
      mergeWorktreeEntry(
        {
          worktreeId: primaryPath,
          workspaceId: workspace.workspaceId,
          path: primaryPath,
          displayName: workspace.displayName?.trim() || basename(primaryPath) || primaryPath,
          kind: "primary",
          status: "ready",
          ...(containing?.branchName ? { branchName: containing.branchName } : {}),
          ...(containing?.headSha ? { headSha: containing.headSha } : {}),
          createdAt: nowIso(),
          updatedAt: nowIso(),
        },
        existing.get(primaryPath),
      ),
    );
  }

  return [...discovered.values()].sort(compareWorktreeEntries);
}

async function parseWorktreeBlock(
  block: string,
  workspace: WorkspaceRef,
  existing: ReadonlyMap<string, WorktreeCatalogEntry>,
): Promise<WorktreeCatalogEntry | undefined> {
  const lines = block
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return undefined;
  }

  const worktreeLine = lines.find((line) => line.startsWith("worktree "));
  if (!worktreeLine) {
    return undefined;
  }

  const path = await canonicalPath(worktreeLine.slice("worktree ".length).trim());
  const workspacePath = await canonicalPath(workspace.path);
  const kind: WorktreeCatalogEntry["kind"] = path === workspacePath ? "primary" : "linked";
  const headLine = lines.find((line) => line.startsWith("HEAD "));
  const branchLine = lines.find((line) => line.startsWith("branch "));
  const status: WorktreeCatalogEntry["status"] = lines.includes("prunable") ? "missing" : "ready";
  const displayName =
    existing.get(path)?.displayName?.trim() || defaultWorktreeDisplayName(workspace, path, kind);
  const entry: WorktreeCatalogEntry = {
    worktreeId: path,
    workspaceId: workspace.workspaceId,
    path,
    displayName,
    kind,
    status,
    ...(headLine ? { headSha: headLine.slice("HEAD ".length).trim() } : {}),
    ...(branchLine
      ? { branchName: normalizeBranchName(branchLine.slice("branch ".length).trim()) }
      : {}),
    createdAt: existing.get(path)?.createdAt ?? nowIso(),
    updatedAt: nowIso(),
    ...(existing.get(path)?.pinned !== undefined ? { pinned: existing.get(path)?.pinned } : {}),
  };

  return entry;
}

function mergeWorktreeEntry(
  nextEntry: WorktreeCatalogEntry,
  existingEntry: WorktreeCatalogEntry | undefined,
): WorktreeCatalogEntry {
  const updatedAt =
    existingEntry && hasSameWorktreeIdentity(existingEntry, nextEntry)
      ? existingEntry.updatedAt
      : nextEntry.updatedAt;
  return {
    ...nextEntry,
    displayName: existingEntry?.displayName?.trim() || nextEntry.displayName,
    createdAt: existingEntry?.createdAt ?? nextEntry.createdAt,
    updatedAt,
    pinned: existingEntry?.pinned ?? nextEntry.pinned,
  };
}

function hasSameWorktreeIdentity(left: WorktreeCatalogEntry, right: WorktreeCatalogEntry): boolean {
  return (
    left.workspaceId === right.workspaceId &&
    left.path === right.path &&
    left.kind === right.kind &&
    left.status === right.status &&
    left.branchName === right.branchName &&
    left.headSha === right.headSha
  );
}

function compareWorktreeEntries(left: WorktreeCatalogEntry, right: WorktreeCatalogEntry): number {
  if (left.kind !== right.kind) {
    return left.kind === "primary" ? -1 : 1;
  }
  if (left.pinned && !right.pinned) return -1;
  if (!left.pinned && right.pinned) return 1;
  if (left.updatedAt !== right.updatedAt) {
    return right.updatedAt.localeCompare(left.updatedAt);
  }
  return left.displayName.localeCompare(right.displayName);
}

function defaultWorktreeDisplayName(
  workspace: WorkspaceRef,
  path: string,
  kind: WorktreeCatalogEntry["kind"],
): string {
  if (kind === "primary") {
    return workspace.displayName?.trim() || basename(path) || path;
  }
  return basename(path) || path;
}

function normalizeBranchName(value: string): string | undefined {
  const branch = value.replace(/^refs\/heads\//, "").trim();
  return branch.length > 0 && branch !== "detached" ? branch : undefined;
}

async function runGit(args: readonly string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", [...args], {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  });
  return stdout;
}

function nowIso(): string {
  return new Date().toISOString();
}

/** The primary checkout of the repository that holds `path`, and its HEAD commit. */
export async function primaryCheckout(
  path: string,
): Promise<{ readonly path: string; readonly head: string }> {
  const output = await runGit(["-C", path, "worktree", "list", "--porcelain"]);
  const block = output.split(/\r?\n\r?\n/)[0] ?? "";
  const lines = block.split(/\r?\n/);
  const root = lines
    .find((line) => line.startsWith("worktree "))
    ?.slice("worktree ".length)
    .trim();
  const head = lines
    .find((line) => line.startsWith("HEAD "))
    ?.slice("HEAD ".length)
    .trim();
  if (!root || !head) throw new Error(`Cannot read the primary checkout of ${path}.`);
  return { path: await canonicalPath(root), head };
}

export async function canonicalPath(pathValue: string): Promise<string> {
  const resolved = resolve(pathValue);
  try {
    return await realpath(resolved);
  } catch {
    return resolved;
  }
}
