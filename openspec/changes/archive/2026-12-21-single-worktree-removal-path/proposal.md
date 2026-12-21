## Why

pi-gui saves each task worktree folder as a workspace entry in `catalogs.json`. The sidebar nests that entry under its project only while git still lists the worktree, or while the worktree tracker (TASK-29) remembers the project. When a worktree is removed any other way, the entry loses its project and shows as a top-level project row. The user has 224 such rows, all for deleted folders under `~/Library/Application Support/pi/worktrees/pi-gui/`, for example "Implement TASK-54" and "test".

The cause is that four code paths remove worktrees, and each does a different part of the cleanup:

- thread archive: `GitWorktreeManager.forceRemoveAppWorktree`,
- startup sweep: `GitWorktreeManager.pruneOrphanedWorktrees`,
- manual "Remove worktree": `GitWorktreeManager.removeWorktree`, then `driver.removeWorkspace`, which deletes the entry and its threads from the catalog,
- rollback of a failed worktree thread start: `GitWorktreeManager.destroyWorktree`.

Related tasks: TASK-29 (Done, added the worktree tracker), TASK-210.

## What Changes

- One function, `GitWorktreeManager.removeAppWorktree`, removes every worktree. It deletes the folder and the `pi/*` branch. Then it ties the saved workspace entry of that folder to the project it came from, in a new catalog field `removedWorktreeOf`.
- The four paths above keep their timing and their git safety rules, but call this function. Their own `git worktree remove` calls are deleted.
- A unit test scans the source and fails when any other code runs `git worktree remove`.
- Manual "Remove worktree" no longer deletes the entry or its threads. Its threads stay under the project, read-only, like threads of an archived owner's worktree today.
- The sidebar reads the project from `removedWorktreeOf`. A removed worktree whose project is not in the app is not listed at all, so it never shows as a top-level row.
- A startup pass ties old leftover entries to their project. It acts once per entry: tied entries are skipped.
- Never deleted: session files, catalog threads, remote branches.
- Not changed: when worktrees are removed, how they are created, folders the user adds, worktrees that still exist.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `worktree-removal`: adds the single removal path, the tie to the project for every removal, and the startup pass for old leftovers.

## Impact

- `apps/desktop/electron/platform/worktrees/worktree-manager.ts`: new `removeAppWorktree`; `removeWorktree`, `forceRemoveAppWorktree`, `destroyWorktree` and `pruneOrphanedWorktrees` call it.
- `apps/desktop/electron/workspace/app-store-worktree.ts`: manual removal keeps the entry; new legacy pass; the startup sweep reads referenced paths from the catalog.
- `apps/desktop/electron/application/app-store-utils.ts` (`buildWorkspaceRecords`) and `app-store.ts` (startup).
- `packages/catalogs/src/types.ts` and `packages/pi-sdk-driver/src/session-supervisor.ts` (`registerWorkspaceRefNow` keeps the new field).
- Tests: new `apps/desktop/tests/unit/worktree-removal-guard.spec.ts`; new tests in `apps/desktop/tests/core/worktrees.spec.ts` and `apps/desktop/tests/core/worktree-cleanup.spec.ts`.
