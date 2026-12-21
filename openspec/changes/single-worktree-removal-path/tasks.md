## 1. One removal function

- [ ] 1.1 Write `apps/desktop/tests/unit/worktree-removal-guard.spec.ts` with the test "only removeAppWorktree runs git worktree remove" (design Decision 6). See it fail on today's code (4 calls).
- [ ] 1.2 Add `GitWorktreeManager.removeAppWorktree` and `RemoveAppWorktreeInput` (Decision 1). Leave `tieRemovedWorktreeEntry` as a stub that does nothing for now.
- [ ] 1.3 Move `removeWorktree`, `destroyWorktree` and `pruneOrphanedWorktrees` onto it. Delete `forceRemoveAppWorktree` and call `removeAppWorktree` from `AppStore.removeTrackedWorktree` (Decision 1).
- [ ] 1.4 Run 1.1 until it passes. Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/worktree-manager.spec.ts` and `pnpm --filter @pi-gui/desktop run test:core:worktrees`; fix what fails. Commit, with the OpenSpec change folder, and push. Open a draft pull request with `--base jk`.

## 2. Entries keep their project

- [ ] 2.1 Write the test "removing a worktree under its project keeps its threads under the project, also after a restart" in `apps/desktop/tests/core/worktrees.spec.ts`. See it fail.
- [ ] 2.2 Add `removedWorktreeOf` to `WorkspaceCatalogEntry` and `isWorkspaceEntry`; keep it in `registerWorkspaceRefNow`; implement `tieRemovedWorktreeEntry` (Decision 2).
- [ ] 2.3 Change manual removal to keep the entry and close its sessions (Decision 3).
- [ ] 2.4 Read `removedWorktreeOf` in `buildWorkspaceRecords`, leave out entries whose project is not in the app, build `referencedPaths` from the catalog, and skip removed entries in the startup availability loop (Decision 4).
- [ ] 2.5 Run 2.1 until it passes, and the existing orphan tests in `worktrees.spec.ts`. Commit and push.
- [ ] 2.6 Write the test "an archived owner's removed worktree stays under its project without the tracking file" in `apps/desktop/tests/core/worktree-cleanup.spec.ts`. Run it until it passes. Commit and push.

## 3. Startup pass for old leftovers

- [ ] 3.1 Write the test "saved entries of worktrees removed before this change move under their project" in `apps/desktop/tests/core/worktree-cleanup.spec.ts`. Seed `catalogs.json` in the user data folder with paths built from `realpath(userDataDir)`. See it fail.
- [ ] 3.2 Extract `repoFolderName`, export `canonicalAppPath`, add `tieLeftoverWorktreeEntries` and call it at startup (Decision 5).
- [ ] 3.3 Run 3.1 until it passes. Commit and push.

## 4. Wrap-up

- [ ] 4.1 Run every scenario's Verified by command, `pnpm --filter @pi-gui/desktop run test:core:worktrees`, the whole `apps/desktop/tests/core/worktree-cleanup.spec.ts`, and the baseline checks in `docs/ci-baseline.md`. Fix what fails.
- [ ] 4.2 Review the diff for unused code and duplicate paths (for example leftover helpers from the deleted removal code). Commit and push.
