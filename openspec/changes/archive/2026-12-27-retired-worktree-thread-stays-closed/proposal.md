## Why

On 2026-12-27 the epic workflow of the project "songster" merged TASK-1.1, archived its lead and removed its worktree while the user was viewing that lead. From then on every lead start failed with "Stored session working directory does not exist", naming the archived lead's folder. Each failed start left a worktree and a thread that no workflow row pointed to: four stray threads in the project's list.

The cause: a state refresh opens the selected thread in pi unless the published state marks its worktree removed, and that mark is written only when a refresh ends. The archive stopped the lead's pi and removed its folder, so the next refresh opened the lead again, pi refused the missing folder, the refresh failed and the mark was never written. Every later refresh failed the same way. A background start ends with a refresh, so it failed after its thread existed, and nothing closed that thread.

No backlog task is linked; the user asked for this fix directly.

## What Changes

- A thread whose worktree was retired (its owner archived) is never opened in pi, from the moment of the retirement. The worktree tracker decides this, not only the published app state.
- A background thread start (a workflow lead, a thread an agent starts) whose last step fails after the thread exists archives that thread, which removes its worktree. The failure still goes to the caller.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `worktree-cleanup`: a thread in a retired worktree stays closed in pi before the app state shows the removal; a failed background start leaves no open thread and no worktree.

## Impact

- `apps/desktop/electron/application/app-store.ts` (`inRemovedWorktree`), `apps/desktop/electron/workspace/app-store-worktree.ts` (`startWorktreeThread`).
- No saved file changes its shape. Subtasks that already failed this way, and the threads their starts left behind, stay as they are; the user closes them by hand.
- A refresh still fails when the selected thread cannot open for another reason, for example a folder deleted outside the app. A background start then fails too, but it no longer leaves a thread behind.
