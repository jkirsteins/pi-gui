## 1. One removal function

- [x] 1.1 Write `apps/desktop/tests/unit/worktree-removal-guard.spec.ts` with the test "only removeAppWorktree runs git worktree remove" (design Decision 6). See it fail on today's code (4 calls).
- [x] 1.2 Add `GitWorktreeManager.removeAppWorktree` and `RemoveAppWorktreeInput` (Decision 1). Leave `tieRemovedWorktreeEntry` as a stub that does nothing for now.
- [x] 1.3 Move `removeWorktree`, `destroyWorktree` and `pruneOrphanedWorktrees` onto it. Delete `forceRemoveAppWorktree` and call `removeAppWorktree` from `AppStore.removeTrackedWorktree` (Decision 1).
- [x] 1.4 Run 1.1 until it passes. Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/worktree-manager.spec.ts` and `pnpm --filter @pi-gui/desktop run test:core:worktrees`; fix what fails. Commit, with the OpenSpec change folder, and push. Open a draft pull request with `--base jk`.

## 2. Entries keep their project

- [x] 2.1 Write the test "removing a worktree under its project keeps its threads under the project, also after a restart" in `apps/desktop/tests/core/worktrees.spec.ts`. See it fail.
- [x] 2.2 Add `removedWorktreeOf` to `WorkspaceCatalogEntry` and `isWorkspaceEntry`; keep it in `registerWorkspaceRefNow`; implement `tieRemovedWorktreeEntry` (Decision 2).
- [x] 2.3 Change manual removal to keep the entry and close its sessions (Decision 3).
- [x] 2.4 Read `removedWorktreeOf` in `buildWorkspaceRecords`, leave out entries whose project is not in the app, build `referencedPaths` from the catalog, and skip removed entries in the startup availability loop (Decision 4).
- [x] 2.5 Run 2.1 until it passes, and the existing orphan tests in `worktrees.spec.ts`. Commit and push.
- [x] 2.6 Write the test "an archived owner's removed worktree stays under its project without the tracking file" in `apps/desktop/tests/core/worktree-cleanup.spec.ts`. Run it until it passes. Commit and push.

## 3. Startup pass for old leftovers

- [x] 3.1 Write the test "saved entries of worktrees removed before this change move under their project" in `apps/desktop/tests/core/worktree-cleanup.spec.ts`. Seed `catalogs.json` in the user data folder with paths built from `realpath(userDataDir)`. See it fail.
- [x] 3.2 Extract `repoFolderName`, export `canonicalAppPath`, add `tieLeftoverWorktreeEntries` and call it at startup (Decision 5).
- [x] 3.3 Run 3.1 until it passes. Commit and push.

## 4. Wrap-up

- [x] 4.1 Run every scenario's Verified by command, `pnpm --filter @pi-gui/desktop run test:core:worktrees`, the whole `apps/desktop/tests/core/worktree-cleanup.spec.ts`, and the baseline checks in `docs/ci-baseline.md`. Fix what fails.
- [x] 4.2 Review the diff for unused code and duplicate paths (for example leftover helpers from the deleted removal code). Commit and push.

## Review fix round 1

- [x] R1.1 (finding 1, rule 1: demonstrated by the reviewer's run) Tie an orphan's entry to the project path, not the git checkout root.
  - In `apps/desktop/electron/platform/worktrees/worktree-manager.ts`, add `readonly gitPath?: string;` to `RemoveAppWorktreeInput`, with the doc comment "A folder of the project's repository where git runs. Defaults to projectPath." Change the `projectPath` doc comment to "Path of the project workspace the worktree was made from. The saved entry is tied to it." In `removeAppWorktree`, use `resolveRepositoryRoot(input.gitPath ?? input.projectPath)`. The tie keeps `input.projectPath`.
  - Add `readonly projectPath?: string;` to `RemoveWorktreeOptions`. In `GitWorktreeManager.removeWorktree`, pass `projectPath: options.projectPath ?? workspace.path, gitPath: workspace.path`.
  - In `apps/desktop/electron/workspace/app-store-worktree.ts` `removeWorktree`, call `store.worktreeManager.removeWorktree(rootWorkspace, input.worktreeId, orphanOf ? { projectPath: input.workspaceId } : {})`. For an orphan, `input.workspaceId` is the project's saved path (the catalog keys a worktree by its project's workspace id, which is the project path), while `rootWorkspace.path` is the repository root from `resolveWorktreeProjectRoot`.
  - Test: add `test("an orphan worktree removed from a subfolder project nests again when that project is added back", ...)` to `apps/desktop/tests/core/worktrees.spec.ts`, after the orphan tests. Steps: `repo = await makeGitWorkspace("orphan-subfolder")`, `project = join(repo, "subfolder")`, `mkdir(project)`, launch with `initialWorkspaces: [project]`, `chooseThreadGrouping(window, "workspace")`, `createWorktreeThread`, accept dialogs, remove the project with its "Remove" menu item, choose "Remove worktree" on the worktree's own folder row, poll until the worktree folder is gone, `addWorkspaceViaIpc(window, project)`, then poll `getDesktopState` until the workspace with the worktree's path has `rootWorkspaceId === root.id` and `worktreeRemoved === true`. Before the fix it fails: the entry is tied to `repo`, so the record is left out and the find returns undefined. The reviewer's version is in `/tmp/pi-wt-review.Vwru6t/worktrees.spec.ts` at line 470.

- [x] R1.2 (finding 2, rule 2: reachable trigger, broken invariant, material consequence) Record the project as soon as the folder is gone, even when the branch delete then fails.
  - Trigger: the `pi/*` branch is checked out in a second worktree. Verified in a spike: `git worktree remove --force --force` removes the folder (exit 0), then `git branch -D pi/owner` fails with "cannot delete branch ... used by worktree". Invariant broken: the requirement "When removeAppWorktree has removed a worktree folder, it SHALL record ... the project". Consequence: without the tracker, the entry can show as a top-level row.
  - In `removeAppWorktree`, move `await this.tieRemovedWorktreeEntry(targetPath, input.projectPath);` to directly after the `confirmPathMissing(targetPath)` check that throws "Worktree folder ... still exists.", and before the `confirmBranchMissing` check. The branch check still throws afterwards, so the tracker still does not count the removal.
  - Test: in `apps/desktop/tests/unit/worktree-manager.spec.ts`, add `test("a forced removal ties the saved entry even when the branch cannot be deleted", ...)`. Make `FakeCatalog.workspaces` keep entries: a `workspaces` array field, `listWorkspaces` returns copies of it, and `upsertWorkspace(entry)` replaces or appends by `workspaceId`. In the test: make a temp git repo with one commit, `git worktree add -b pi/owner <tmp>/owner`, `git worktree add --force <tmp>/second pi/owner`, push a saved entry `{ workspaceId: owner, path: owner, displayName: "owner", lastOpenedAt: now, sortOrder: 0 }` (canonical paths through `realpath`), create `new GitWorktreeManager({ catalogStorage })` without `isAppWorktreePath`, and expect `removeAppWorktree({ projectPath: repo, path: owner, branchName: "pi/owner", force: true })` to reject with `/Branch pi\/owner still exists/`. Then expect the folder to be missing and the saved entry's `removedWorktreeOf` to equal `repo`. Before the fix the entry has no `removedWorktreeOf`, because the throw comes before the tie.

- [x] R1.3 (finding 3, rule 5: `apps/desktop/tests/AGENTS.md` says an IPC shortcut for visible behaviour must have the missing UI documented in the spec) Commit the reworded scenario "Removing a worktree under its project keeps its threads under the project, also after a restart" in `specs/worktree-removal/spec.md` (already edited by the designer). It now says the test calls `window.piApp.removeWorktree` directly because a worktree whose project is in the app has no "Remove worktree" action. Add no new UI. The test in `apps/desktop/tests/core/worktrees.spec.ts` already makes that call. Change only its comment above the call to: `// The sidebar has no Remove worktree action for a worktree whose project is in the app; the orphan row's action makes this same call.` The test name and the Verified by command stay the same.

- [x] R1.4 (finding 4, rule 3: the reviewer showed the check still passes with the catalog tie removed, and the review bar covers "the archive case holds without the tracking file") Make the archive test depend on the catalog tie only.
  - In `apps/desktop/tests/core/worktree-cleanup.spec.ts`, test "an archived owner's removed worktree stays under its project without the tracking file": before the relaunch, `const twin = await makeGitWorkspace("cleanup-project");` (same folder name as the rig's project, so the same slug), then `await addWorkspaceViaIpc(rig.window, twin)` and `await waitForWorkspaceByPath(rig.window, twin)`. In the relaunch callback, delete both `tracked-worktrees.json` and `tracked-worktrees.json.bak` with `rm(..., { force: true })`. In `finally`, remove `dirname(twin)` with `rm(..., { recursive: true, force: true })`.
  - Proof that it now fails without the fix it guards: comment out the `tieRemovedWorktreeEntry` call in `removeAppWorktree`, run the test, see it fail (the workspace comes back as `primary`), then restore the call. Report this run.
  - Commit the reworded scenario in `specs/worktree-removal/spec.md` (already edited by the designer) with this change. The test name and the Verified by command stay the same.

- [x] R1.5 Run the Verified by commands of all four scenarios, the two new tests, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/worktree-manager.spec.ts` and `pnpm --filter @pi-gui/desktop run test:core:worktrees`. Fix what fails. Commit and push.

Refuted findings: none.
