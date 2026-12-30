## Why

Archive, restore, pin and rename show their result at the click. The other list and project actions wait for the desktop's main process. A fork into a worktree keeps its dialog open until git and pi are ready, which can take many seconds. On the phone, a project rename or removal shows only after the desktop answers.

This is backlog task TASK-473.19. The rules of these actions moved to the shared Rust core in TASK-473.26, so the early results are added there once.

## What Changes

On the desktop, these show their result at the click, with no spinner:

- mark as read
- remove project and remove worktree
- archive and restore of a script run
- pause, resume and delete of a scheduled task

When one fails, the old row comes back with the error under it. A script run's row shows errors for the first time. Before, a failed archive, restore or stop from that row showed nothing.

A fork becomes a starting thread, as New thread does:

- The dialog closes as soon as main has listed the fork. The setup steps show in the starting thread.
- A failed setup shows its error there, with Dismiss, and leaves no worktree behind.
- When setup ends, the window opens the fork, unless the user went somewhere else meanwhile.

On the phone, a project rename, remove project and remove worktree show at once. A refusal brings the old name or project back with the error.

Not in this change:

- Stop (TASK-473.22), new phone buttons, a Retry button.
- The questions before a removal, and what each action does.
- Restore, archive, pin and rename on the desktop. They are instant already.
- Hide icon and Detect icon. They keep their spinner.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `action-feedback`: the actions above show their result instead of a spinner; the fork dialog closes once the fork is listed.
- `thread-setup`: a fork opens at once and shows its setup inline.
- `action-queue`: a fork answers before its slow part.
- `shared-client-core`: the core says what these actions show early, and holds the rules for script runs and scheduled tasks.
- `remote-client-core`: a project rename or removal shows at once on the phone.

## Impact

- Rust: `thread_actions.rs` in `crates/pi-client-core` and `crates/pi-client-wasm`; `header.rs`, `archive.rs`, `app.rs` and `runs.rs` in `crates/pi-remote-core`. No Swift change.
- Window: `state-patches.ts`, `thread-action-facts.ts`, the action tracker, `use-workspace-menu.tsx`, `use-thread-actions.ts`, `sidebar.tsx`, `run-row.tsx`, `scheduled-tasks-view.tsx`, `use-tree-fork-modals.tsx`, `thread-start-surface.tsx`, `thread-start-row.tsx`.
- Main: `app-store-worktree.ts`, `phone-projection.ts`, one test hook. Driver: `ForkSessionOptions` gets an optional `sessionId`.
- `piApp.forkThread` now answers with the starting fork, not with the finished one. Three existing tests wait for the finished fork instead.
- No change to the remote protocol or to saved data.
