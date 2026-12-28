## Why

On the phone, the open Merge queue section did not tell a lane from the tasks inside it. The lane label and a task title had the same font and color. Every task row had a "Leave queue" text button that cut the title short. The lane showed "Active" or "Waiting", which only repeated the step text of its first task.

The user approved a new look. No backlog task is linked; the user asked for this change directly.

## What Changes

- **A lane is a small header.** A branch symbol and the lane label, in a small muted font, above its tasks. The words "Active", "Waiting" and "Paused" no longer show. They stay as the accessibility value of the lane group.
- **A paused lane** shows its pause text with the pause symbol and the Resume button under its header.
- **The tasks of a lane are one card.** A filled rounded rectangle, one row per task, with a line between two rows that starts under the titles.
- **A task row starts with the symbol of its kind.** The symbol and color are the ones of the chip of that kind in the Merge queue row. The whole row opens the thread.
- **Leave queue leaves the row.** It is an item of the row's context menu and an accessibility action. The thread screen keeps its Leave queue button.
- **The phone core gives each task its kind.** `MergeEntryView.kind` comes from the rule of the shared client core that counts the chips (`Entry::chip_kind`), so a row's symbol and the chip counts cannot disagree.

Not changing: the Merge queue row and its chips; the thread screen's place bar; the remote protocol; the desktop.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ios-app`: how the open Merge queue section shows a lane and its tasks, and where Leave queue is offered.
- `remote-client-core`: each entry of `merge_queue` carries `kind`.

## Impact

- `crates/pi-client-core`: `src/merge_queue.rs` (`Entry::chip_kind`, used by `summary`).
- `crates/pi-remote-core`: `src/view.rs` (`MergeEntryView.kind`), `src/merge_queue.rs`.
- `apps/ios`: `Pi/Views/MergeQueueSection.swift`, `Pi/Views/ThreadListView.swift`, `PiUITests/DesktopE2ETests+MergeQueue.swift`. A lane header and each task are now list rows of their own, because a list gives one context menu to a whole row.
- The look is judged by eye from simulator screenshots. No automated check covers it.
