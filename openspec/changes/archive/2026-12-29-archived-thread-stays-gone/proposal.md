## Why

The user archived a thread that had an open approval card. Its row showed as active again while the archive ran (TASK-473.16). An archive stops runs, closes cards and removes worktrees, so it can take seconds.

Today only the window that was clicked hides the row. Main does not tell anyone else that the thread is leaving. A spike showed that a second window and the phone keep the row until the archive ends.

## What Changes

- Main marks the thread, and every thread it archives with it, as `archivePending` when the archive starts. It publishes the mark before the slow work.
- Main keeps the mark until the archive has ended and the result is published.
- If the archive fails part-way, archived threads stay archived. The others are listed again in every window and on the phone.
- An archived thread never carries the mark. When the archive ends, every window lists the thread in the Archived group.

Not in this change: a Retry button, restore and other list actions (TASK-473.19), what archiving does, the confirm question, and how errors look.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `action-feedback`: a thread stays out of every window and the phone while its archive runs.
- `remote-client-core`: a refusal shows its error also when the desktop removed the thread first.

## Impact

- Main process: `apps/desktop/electron/application/app-store.ts` and `apps/desktop/electron/workspace/app-store-workspace.ts`. One test hook in `apps/desktop/electron/main.ts`.
- No product change in the shared core, the phone core, the window or the remote protocol. The core already leaves out threads marked `archivePending`.
