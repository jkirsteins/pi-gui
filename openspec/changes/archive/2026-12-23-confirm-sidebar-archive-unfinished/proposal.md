## Why

A sidebar row can move just before the user presses its archive icon, for example when a new row appears above it. The click then lands on another row. That can archive a thread that is still in progress, with no warning.

## What Changes

- The archive icon button on a thread row in the sidebar asks first when the thread is not done. It opens the native confirm dialog: `Archive "<thread title>"? It is not done.`
- OK archives the thread as today. Cancel does nothing.
- "Not done" means the title has no `Done`, `Merged` or `Closed` stage. Threads with no stage (plain chats, worker threads) count as not done.
- Threads with a `Done`, `Merged` or `Closed` stage still archive in one click.
- Unchanged: the thread menu "Archive thread" item, the archive keyboard shortcut, the command palette, inline question answers such as "Done and archive", the Restore button on archived rows, project run rows, and agent archiving through `archive_child_threads`.

## Capabilities

### New Capabilities

- `sidebar-archive-confirm`: the sidebar archive icon asks before it archives a thread that is not done.

### Modified Capabilities

None.

## Impact

- `apps/desktop/src/features/threads/sidebar.tsx` (`ThreadSessionRow`, the archive button `onClick`).
- `apps/desktop/contracts/stage-title.ts` (a small `isFinishedStage` helper) and `apps/desktop/contracts/thread-groups.ts` (reuses it).
- Existing e2e tests that click the sidebar archive icon on a plain thread must accept the new dialog.
