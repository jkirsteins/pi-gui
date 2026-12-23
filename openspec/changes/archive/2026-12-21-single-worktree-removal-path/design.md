## Context

A task thread runs in a worktree at `<userData>/worktrees/<repo folder>/<folder>`. pi-gui saves the folder as a workspace entry in `catalogs.json` (`workspaces`), and its threads are keyed to that entry.

`buildWorkspaceRecords` (`apps/desktop/electron/application/app-store-utils.ts`) gives a workspace a parent project in two ways:

1. `resolveWorkspaceRoots`: a `linked` row in the worktree catalog. Those rows come from `git worktree list`, so they vanish when the worktree is removed.
2. `WorktreeTracker.retiredWorktrees()`: only worktrees the tracker retired itself (thread archive).

Without either, the record gets kind `primary` and the sidebar shows it as a top-level project.

Four paths run `git worktree remove` today, all in `apps/desktop/electron/platform/worktrees/worktree-manager.ts`:

| Path                                       | Method                   | Git flags         | Branch delete |
| ------------------------------------------ | ------------------------ | ----------------- | ------------- |
| Thread archive (tracker)                   | `forceRemoveAppWorktree` | `--force --force` | `branch -D`   |
| Manual "Remove worktree"                   | `removeWorktree`         | none              | `branch -d`   |
| Rollback of a failed worktree thread start | `destroyWorktree`        | `--force`         | `branch -D`   |
| Startup sweep                              | `pruneOrphanedWorktrees` | none              | `branch -d`   |

The manual path then calls `driver.removeWorkspace(worktree.path)`. That deletes the workspace entry and all its threads from the catalog (`JsonCatalogStore.workspaces.deleteWorkspace`). Session files stay on disk, but the app no longer lists them.

## Goals / Non-Goals

Goals:

- One function runs `git worktree remove`, and a test enforces it.
- That function also records the project on the folder's saved entry, so the entry nests under the project after any removal, also after a restart.
- A startup pass ties the user's old leftover entries to their project.

Non-Goals:

- When worktrees are removed and how they are created.
- Folders the user deletes by hand outside the app, after this change.
- Worktrees under the legacy shared root `~/.pi/worktrees`.
- Worktree totals in Settings: manual removal still does not count.

## Decisions

### 1. `removeAppWorktree` is the one removal function

Add to `GitWorktreeManager`:

```ts
export interface RemoveAppWorktreeInput {
  /** Path of the project workspace the worktree was made from. Git runs in its repository. */
  readonly projectPath: string;
  readonly path: string;
  readonly branchName?: string;
  /** true: `worktree remove --force --force` and `branch -D`. false: `worktree remove` and `branch -d`. */
  readonly force: boolean;
}

async removeAppWorktree(input: RemoveAppWorktreeInput): Promise<void>
```

Steps, in order:

1. `targetPath = await canonicalPath(input.path)`. If `options.isAppWorktreePath` is set and returns false for `targetPath`, throw `Only worktrees created by pi-gui can be removed here.`
2. If `input.force` is true and `input.branchName` does not start with `pi/`, throw `Only pi/* branches can be removed here.`
3. `repoRoot = await resolveRepositoryRoot(input.projectPath)`.
4. Run `git -C <repoRoot> worktree remove [--force --force] <targetPath>`. On error, rethrow unless `confirmPathMissing(targetPath)` is true.
5. Run `git -C <repoRoot> worktree prune`; ignore errors.
6. If `branchName` starts with `pi/`: with `force`, run `branch -D` and ignore errors; without `force`, call the existing `deleteAppWorktreeBranch` (`branch -d`, warns and keeps unmerged work).
7. If `confirmPathMissing(targetPath)` is false, throw `Worktree folder <path> still exists.` With `force` and a `pi/` branch, if `confirmBranchMissing` is false, throw `Branch <name> still exists.`
8. Call `tieRemovedWorktreeEntry(targetPath, input.projectPath)` (Decision 2).

This is the only `git worktree remove` call in the code. The four paths change as follows:

- `removeWorktree` (manual) keeps its primary check and its `isRemovableAppWorktree` check. Then it calls `removeAppWorktree({ projectPath: workspace.path, path: targetPath, branchName: existing?.branchName, force: options.force ?? false })` and then `refreshWorktrees(workspace)`. Its own try/catch around git is deleted.
- `forceRemoveAppWorktree` is deleted. `AppStore.removeTrackedWorktree` (`app-store.ts`) calls `removeAppWorktree({ projectPath: worktree.projectPath, path: worktree.path, branchName: worktree.branchName, force: true })`. Step 2 keeps its `pi/*` rule.
- `destroyWorktree` keeps its "never throws" contract: it calls `removeAppWorktree({ projectPath: workspace.path, path: input.path, branchName: input.branchName, force: true })` inside a try/catch that ignores errors, then refreshes as today.
- `pruneOrphanedWorktrees` keeps its candidate, `pi/*` and merged checks. For removal it calls `removeAppWorktree({ projectPath: repoRoot, path: candidatePath, branchName, force: false })` in its existing try/catch, and pushes to `removed` on success. Without `--force`, git still refuses a dirty worktree.

### 2. The saved entry records its project in `removedWorktreeOf`

Add `removedWorktreeOf?: string` to `WorkspaceCatalogEntry` (`packages/catalogs/src/types.ts`). It holds the path of the project workspace. Accept it in `isWorkspaceEntry` (`catalog-codec.ts`): undefined or a string.

`GitWorktreeManager.tieRemovedWorktreeEntry(path, projectPath)` (private): read `catalogStorage.workspaces.listWorkspaces()`, find the entry whose `path` equals `path`. If there is one and its `removedWorktreeOf` differs from `projectPath`, write it back with `upsertWorkspace({ ...entry, removedWorktreeOf: projectPath })`. No entry: do nothing. The startup sweep only removes worktrees that have no entry, so for it this step finds nothing.

`SessionSupervisor.registerWorkspaceRefNow` (`packages/pi-sdk-driver/src/session-supervisor.ts`) rebuilds the entry field by field. It must keep `current?.removedWorktreeOf`. No other writer drops it (`touchWorkspaceNow` spreads the entry; `app-store.ts` only adds new entries).

### 3. Manual removal keeps the entry and its threads

In `removeWorktree` (`apps/desktop/electron/workspace/app-store-worktree.ts`), delete the call `store.driver.removeWorkspace(worktree.path)`. Instead, close each open session of the worktree: for every catalog session whose `workspaceId` equals the worktree path, call `store.driver.closeSession(ref)` and ignore errors. Selection handling stays as today.

The threads then behave like threads of an archived owner's removed worktree: listed under the project, read-only (existing `worktreeRemoved` handling in `thread-groups.ts`, `use-task-threads.ts` and `AppStore.inRemovedWorktree`).

### 4. The sidebar reads `removedWorktreeOf`

In `buildWorkspaceRecords`:

- `removedFrom = workspace.removedWorktreeOf ?? removedWorktrees.get(workspace.path)`. The tracker map still covers the time between a retirement and its removal.
- If `removedFrom` is set and no catalog workspace has `path === removedFrom`, the record is left out of the result (`flatMap` returning `[]`). The project is not in the app, so the entry has nowhere to nest, and it must not show as a top-level row. If the user adds the project again, the entry nests under it. This keeps the existing orphan scenario true: "the app state has no workspace for the worktree's path".
- Otherwise the logic stays: `rootWorkspaceId` is the live git owner, else the workspace with `path === removedFrom`.

Two more readers change so they use the catalog, not the state:

- `reconcileWorktrees` builds `referencedPaths` from `catalogStore.workspaces.listWorkspaces()` instead of `store.workspaceState().workspaces`, so a left-out entry still protects its path.
- The startup loop in `app-store.ts` that skips `retiredWorktrees()` paths also skips known workspaces whose `removedWorktreeOf` is set. Their folders are gone on purpose, so no "unavailable folder" startup warning is raised for them.

### 5. Startup pass for old leftovers

Add `tieLeftoverWorktreeEntries(store: WorkspaceOwnerHost): Promise<void>` to `app-store-worktree.ts`. `app-store.ts` calls it once during initialization, before `this.driver.listWorkspaces()` in the workspace sync block, inside a try/catch that logs a warning.

Rules:

1. `root = <canonical userData>/worktrees`, canonicalized like `appWorktreeRootMatcher` does (nearest existing ancestor through `realpath`). Export that helper from `app-worktree-roots.ts` as `canonicalAppPath`.
2. Projects: every catalog workspace whose path is not inside `root`, keyed by `repoFolderName(project.path)`.
3. Candidates: every catalog workspace with no `removedWorktreeOf`, whose path relative to `root` has exactly two parts `<repo folder>/<folder>`, and for which `confirmPathMissing(path)` is true.
4. If exactly one project has `repoFolderName === <repo folder>`, write `upsertWorkspace({ ...entry, removedWorktreeOf: project.path })`. With zero or several matches, leave the entry unchanged.

`repoFolderName(path) = clampSlug(slugify(basename(path) || "repo"), 20)` is extracted from `defaultWorktreeOptions` in `app-store-worktree.ts`, and worktree creation uses the same helper. It runs at every start, but a tied entry is skipped, so each entry changes once.

### 6. Guard test

`apps/desktop/tests/unit/worktree-removal-guard.spec.ts` exports nothing. It holds a helper `findWorktreeRemoveCalls(roots: string[]): { file: string; line: number }[]`:

- It walks the roots, skipping `node_modules`, `dist`, `out` and files matching `.test.` or `.spec.`.
- It reads `.ts`, `.tsx`, `.js`, `.mjs` and `.cjs` files and matches `/["'\`]worktree["'\`]\s*,\s*["'\`]remove["'\`]|\bworktree\s+remove\b/g`. `\s` spans newlines.
- It drops matches on lines that start with `*` or `//` after whitespace.

The test "only removeAppWorktree runs git worktree remove" asserts:

1. Scanning `apps/desktop/electron`, `packages` and `plugins` from the repository root gives exactly one call, in `worktree-manager.ts`.
2. Its offset lies between the index of `async removeAppWorktree(` and the first `\n  }\n` after it.
3. A copy of `worktree-manager.ts` in a temp folder, with `async function extra() { await runGit(["-C", repo, "worktree", "remove", path]); }` appended, scanned on its own, gives two calls.

## Spikes

1. Real data, read-only. Copied `~/Library/Application Support/pi/catalogs.json` and `tracked-worktrees.json` to `/tmp/wt-spike/`, analysed with `/tmp/wt-spike-analyze.py`. Results:
   - 305 workspaces. 7 outside the worktree root, all existing projects. 298 under `<root>/pi-gui/`.
   - 74 under the root have a `linked` worktree catalog row and an existing folder: they nest today and are untouched by this change.
   - 224 have a missing folder and no `linked` row. All are under repo folder `pi-gui`. For every one, exactly one project slug matches (`pi-gui` -> `/Users/janis.kirsteins/Projects/pi-gui`). 0 unresolved. 0 have an unarchived thread.
   - The other six project slugs (`wordlike`, `ragetetris`, `kirsteins-me`, `08-survidle`, `gymapp`, `webometer`) are all distinct.
   - `tracked-worktrees.json` now exists with 1 tracked worktree and 0 retired, so the tracker cannot help with the 224.
2. Guard regex, `/tmp/wt-spike/guard.mjs` over `apps/desktop/electron packages plugins` on today's code: it finds the 4 calls at `worktree-manager.ts` lines 208 (split over two lines), 258, 293 and 348, skips the doc comment at line 311, and exits 1. So it sees the multi-line form and fails on extra calls.
3. Code reading: `reconcileWorktrees` skips every path that a catalog worktree row or a workspace references, so the sweep never removes a worktree that has a saved entry. `deleteWorkspace` drops the entry's sessions from the catalog. `registerWorkspaceRefNow` drops unknown entry fields. `cloneWorkspaceEntry` spreads, so the codec keeps new fields.

## Risks / Trade-offs

- Manual "Remove worktree" now keeps the threads, read-only, where it deleted them from the app before. This follows the user's rule that thread history is never deleted.
- A removed worktree whose project is not in the app is not listed at all until the project is added again.
- A legacy entry with no single matching project stays a top-level row. The user's data has none.
- The guard scans text. A call built in another way (for example a joined string) would pass it. Review covers that.

## Review bar

The checks prove:

- The source holds exactly one `git worktree remove` call, inside `removeAppWorktree`, and the guard fails on a second one.
- In the real Electron app: manual removal under a project and removal on archive leave the entry in the state as a removed worktree of the right project, with its threads, and no top-level row, also after a restart. The archive case holds without the tracking file.
- In the real Electron app: the startup pass ties leftovers that match one project, leaves a non-matching entry and a user folder unchanged, and deletes no entry or thread.
- The existing worktree tests still pass (orphan removal, startup sweep, rollback, archive removal, read-only threads).

Not covered, accepted risk:

- The tie step for the startup sweep and the rollback path, because no saved entry exists in those paths.
- Closing the runtime of a thread that is running when its worktree is removed by hand.
- The startup warning skip for removed entries.
- How the rows look (icons, order, styling).

## Review fix round 1

The fix plan is in `tasks.md`, section "Review fix round 1" (R1.1 to R1.5). It changes these decisions:

- Decision 1: `RemoveAppWorktreeInput` gets `gitPath?` (where git runs). `projectPath` is only the path the entry is tied to. An orphan's manual removal ties to the project's saved path, not to the repository root. The tie runs as soon as the folder is confirmed gone, before the branch check.
- Two scenarios are reworded, with the same names and Verified by commands. Manual removal under a project documents that it has no sidebar action and uses the `removeWorktree` call. The archive scenario also deletes the tracker backup and adds a same-slug project, so only the catalog tie can nest the entry.
