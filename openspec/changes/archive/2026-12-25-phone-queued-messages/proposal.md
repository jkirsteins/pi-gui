## Why

When the user taps Queue on the phone while a thread runs, the desktop puts the message in the thread's queue. The phone never hears about that queue, so the message seems to vanish. The user cannot see that it was queued, and cannot steer, edit or delete it from the phone. The desktop composer can do all of that. The user wants the same on the phone. The user chose to continue without a backlog task.

## What Changes

- Protocol (new version 12, see design decision 1):
  - `StateSnapshot.queue` and `StateChange.queue` carry the open thread's queued messages, like `cards`. Each item has an id, a preview text, an attachment count and two flags, `can_steer` and `can_edit`.
  - Three new thread actions in the existing `command` message: `steer_queued { message }`, `edit_queued { message, text }` and `remove_queued { message }`.
  - The phone sends the new actions only to a desktop of version 12 or higher. An older phone ignores the new `queue` field.
- Desktop:
  - The phone view sends the open thread's queue (`queuedComposerMessagesBySession`) with every snapshot, and a change each time the queue changes.
  - The desktop works out each item's preview and flags with the desktop composer's rules. Annotated prompts show the desktop's preview and cannot be edited. Shell commands and steer-mode items cannot steer.
  - `steer_queued` and `remove_queued` run the desktop's own Steer and Delete. `edit_queued` replaces the item's text in place. It keeps its id, place, mode and attachments, and it does not touch the desktop composer.
- Phone core (`crates/pi-remote-core`):
  - `ThreadView.queue` lists the open thread's queued items, with `can_steer`, `can_edit` and `can_delete` worked out for the current connection.
  - New events `SteerQueued`, `RemoveQueued`, `EditQueued` and `CancelQueuedEdit`.
  - The phone owns its own edit (design decision 4). Edit loads the item's text into the phone composer. Queue then sends `edit_queued`. Cancel puts the earlier draft back.
- Demo: a new long-running demo thread with two queued items, and handling of the three new actions.
- iOS: a queue list above the composer with Steer, Edit and Delete on each item. An "Editing queued message" bar with Cancel while an edit is open.

Not in this change: any change to how the desktop queues or delivers messages, or to the desktop's queue UI; editing attachments of a queued item on the phone; queue thumbnails on the phone; showing more than 8 queued items on the phone.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-protocol`: version 12, the `queue` field and the three queue actions.
- `desktop-remote-api`: the phone view sends the open thread's queue, and the phone's queue commands run the desktop's queue actions.
- `remote-client-core`: the queue in the thread view, its actions, and the phone's own edit flow.
- `ios-app`: the queue list and the edit flow in the thread screen.

## Impact

- `crates/pi-remote-protocol`: `src/envelope.rs`, `src/lib.rs`, `README.md`, generated TypeScript and Swift, tests.
- `apps/desktop/contracts`: `annotation-prompt.ts` moves here from the renderer so main can use it.
- `apps/desktop/electron`: `remote/phone-projection.ts`, `remote/phone-view.ts`, `remote/phone-commands.ts`, `ipc/request-validation.ts`, `conversation/app-store-composer.ts`, `application/app-store.ts`, `main.ts`, unit tests.
- `apps/desktop/src`: imports of the moved annotation file, and `queued-composer-messages.tsx` uses the shared preview.
- `crates/pi-remote-core`: mirror, view, effects, app, a new queue module, demo, tests.
- `apps/ios`: `Views/ThreadScreen.swift`, `Views/ComposerBar.swift`, a new `Views/QueuedMessages.swift`, a new UI test file.
- Coordination: pull request #245 (Phone New project) took protocol version 11 and has merged into `jk`, so this change takes 12.
