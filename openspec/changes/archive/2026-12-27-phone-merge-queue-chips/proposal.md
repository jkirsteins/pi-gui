## Why

The phone's Merge queue row shows its summary as one line of words. On a narrow phone the longest case is cut: "Lane paused, 1 merging, 1 waiting, 1 fix...". The user asked: "Make the potentially cut off line shorter. Can we use icons or some symbols there and or colors to indicate status?"

No backlog task is linked; the user asked for this change directly.

## What Changes

- The shared client core's merge queue summary carries the four counts its text is built from: paused lanes, and merging, waiting and fixing tasks. Its text and its attention mark do not change.
- The phone core's `merge_queue_row` carries the same four counts next to `summary_text`.
- The phone's Merge queue row shows one chip per count that is not zero, in the order paused, merging, waiting, fixing. A chip is a symbol and the number, with no words. Paused and fixing are in the warning color, merging in the accent color, waiting muted. With every count zero the row shows the core's text, "Empty".
- When the title and the chips do not fit one line, the chips go under the title.
- The row's accessibility label stays "Merge queue, <summary text>".

Not part of this change: the desktop's row keeps its text, and the remote protocol does not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-client-core`: `merge_queue_row` has the four counts.
- `ios-app`: the Merge queue row shows chips in place of the summary text.

## Impact

- `crates/pi-client-core/src/merge_queue.rs` and its test; `crates/pi-remote-core` (`view.rs`, `merge_queue.rs`, `tests/merge_queue.rs`).
- `apps/ios/Pi/Views/MergeQueueSection.swift`; `apps/ios/PiUITests/DesktopE2ETests+MergeQueue.swift`, `DesktopE2ETests+Glass.swift`.
- `crates/pi-client-wasm` and the desktop read only the text and the attention mark, and do not change.
