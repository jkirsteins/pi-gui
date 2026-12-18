## Why

On 2026-12-18 the Mac ran out of disk. pi-gui had left 273 task worktrees under `~/Library/Application Support/pi/worktrees/pi-gui/`, many with multi-GB Rust `target/` folders. Nothing removes a worktree when its thread is archived, and nothing shows how many worktrees pi-gui made and removed. Backlog task: TASK-29.

## What Changes

- pi-gui no longer creates a worktree without a thread. The folder menu's "Create permanent worktree" and its whole code path (IPC channel, preload method, store methods, menu hook) are deleted. The "Remove worktree" action stays.
- pi-gui records every worktree it creates: folder, branch, project, owner thread and creation time. Every worktree now has an owner: the thread created with it, a task lead or a plain thread.
- Archiving the owner removes the worktree folder and deletes its local `pi/*` branch, even with uncommitted, unpushed or unmerged work. There are no git checks. Archiving is the approval. One hook runs after every archive write, so it covers the sidebar Archive, the cascade from a workflow thread and the automatic archive of a finished epic lead. Scenarios check these three.
- Archiving an epic workflow thread now also archives its open subtask leads and their workers, as the user expects from the cascade. A running worker is stopped, as archive already does. Each lead's worktree is then removed.
- Archiving a worker on its own leaves the worktree alone. Workers live in their lead's worktree and own nothing.
- A thread in a removed worktree opens read-only. It shows its transcript, has no composer and no Restore. It raises no error when opened, and the missing folder raises no startup warning.
- Settings shows two running totals: worktrees created and worktrees removed. Both are kept across restarts. A failed removal is not counted.
- Never deleted: the remote branch, session files and transcripts.
- Not changed: the startup prune. Worktrees made before this change are not recorded, not removed and not counted.

## Capabilities

### New Capabilities

- `worktree-cleanup`: recording the worktrees pi-gui makes with a thread, removing them when their owner is archived, read-only threads of removed worktrees, and the created and removed totals in Settings.

### Modified Capabilities

- `action-feedback`: the folder-row feedback requirement no longer lists "Creating worktree..."; the inline-error requirement loses its "Create permanent worktree" scenario (replaced by an equal requirement under a new name, because OpenSpec cannot drop one scenario from a modified requirement).
- `worktree-removal`: the orphan scenario makes its worktree by starting a thread in the Worktree environment.

The epic archive cascade is part of `worktree-cleanup`, because it exists to remove the leads' worktrees.

## Impact

- `apps/desktop/electron/platform/worktrees/`: a new tracking store (`worktree-tracking.ts`, file `tracked-worktrees.json` in the user data folder) and a forced removal method on `GitWorktreeManager`.
- `apps/desktop/electron/workspace/app-store-worktree.ts`: record the worktree after its thread is created: in `createThreadSession` (every new Worktree thread, whether the user, `start_thread` or an epic workflow starts it) and in `forkThread`.
- `apps/desktop/electron/workspace/app-store-workspace.ts`: archive paths start the removal; archiving a workflow thread archives its leads.
- `apps/desktop/electron/application/app-store.ts`: state fields, no runtime for removed-worktree threads, no startup warning for their folders.
- `apps/desktop/contracts/desktop-state.ts`: `WorkspaceRecord.worktreeRemoved` and `DesktopAppState.worktreeTotals`.
- Deleted: `createWorktree` in `app-store-worktree.ts`, `app-store-workspace.ts`, `app-store.ts`, `preload.ts`, `register-desktop-ipc.ts`, `request-validation.ts` (`expectCreateWorktreeInput`), `contracts/ipc.ts` (channel and API method), `contracts/desktop-state.ts` (`CreateWorktreeInput`), `use-workspace-menu.tsx` and the menu item in `sidebar.tsx`.
- Renderer: Settings General section, the composer's read-only surface, the archived row's Restore button and the thread menu.
- Tests: new `apps/desktop/tests/core/worktree-cleanup.spec.ts`, two new tests in `apps/desktop/tests/core/epic-workflow.spec.ts`. Tests that made worktrees through the removed action switch to a new helper that starts a thread in the Worktree environment.
