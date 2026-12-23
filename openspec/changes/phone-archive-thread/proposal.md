## Why

Finished tasks pile up in the iOS app's thread list. Today the user can clear them only from the desktop sidebar. The user wants to archive a thread or a task straight from the phone's list, with a swipe or a long press. The user chose to continue without a backlog task.

## What Changes

- Protocol (new version 7): `ThreadAction` gets `archive`. The phone sends it in the existing `command` message, and the desktop answers with the existing `command_result`. The phone sends it only to a desktop of version 7 or higher, so an older desktop never gets a message it cannot read.
- Desktop: a phone `archive` command runs the same store action as the sidebar's Archive (`archiveSession`): it stops the thread, archives it with every thread it started and its workflow tree, retires owned worktrees and deletes scheduled tasks. It runs in the window action queue, in the window that shows the thread (if any), so that window moves off the archived thread as it does after a sidebar archive. An unknown or already archived thread gets the existing clear errors "Unknown thread" and "The thread is archived".
- Phone core (`crates/pi-remote-core`):
  - New event `ArchiveThread { thread }`. A finished thread (stage Done, Merged or Closed) is sent at once. Any other thread opens the existing confirmation with `Archive "<title>"? It is not done.` and the button "Archive", the desktop sidebar's wording.
  - The existing project confirmation becomes a general one: it holds either a project header action or a thread archive. Its events are renamed from `ConfirmProjectAction` and `CancelProjectAction` to `ConfirmAction` and `CancelConfirm`.
  - Each thread row gets `can_archive`. It is true when the phone is online on a fresh view of a version 7 desktop, or in the demo, and no archive of that row waits for an answer.
  - A refused archive shows its error on the project header, where header errors already show. A lost connection shows "Not confirmed: the connection was lost." there.
  - The demo host archives a thread too, and gets one finished thread, so the UI test can run without a desktop.
- iOS: each thread row gets a trailing swipe action "Archive" (a full swipe archives too) and a long press context menu with "Archive", both only when `can_archive` is true. The existing `confirmationDialog` in `ThreadListView` draws the confirmation and sends the renamed events.

Not in this change: restoring an archived thread on the phone; any change to the desktop sidebar's archive; nesting child threads on the phone (TASK-360.42); any pending mark on a row while its archive waits.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-protocol`: version 7 with the `archive` thread action.
- `desktop-remote-api`: a phone archive command runs the sidebar's archive.
- `remote-client-core`: archive from the list, with the shared confirmation for threads that are not done.
- `ios-app`: swipe and long press archive on thread rows.

## Impact

- `crates/pi-remote-protocol`: `src/envelope.rs`, `src/lib.rs`, `README.md`, generated TypeScript and Swift, tests.
- `apps/desktop/electron`: `ipc/request-validation.ts` (`expectPhoneCommand`), `remote/phone-commands.ts`, `main.ts` (phone command host), tests.
- `crates/pi-remote-core`: effects, view, header, a new archive module, app, connection, demo, tests, generated Swift types.
- `apps/ios`: `Views/ThreadListView.swift`, a new UI test file.
- Coordination: open pull requests #225 and #228 also take protocol version 7. This change takes the next free version on `jk` when it merges, and the lead records the new number with `amend_contract`.
