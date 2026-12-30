## Why

The phone's Merge queue row shows icon-and-count chips. The desktop's row still shows the words "2 merging, 1 waiting". The user asked: "Why is the rendering diverged between phone and desktop?" The shared client core exists so that both shells show one thing.

No backlog task is linked; the user asked for this change directly.

## What Changes

- The shared client core's merge queue summary carries the chip list itself: one chip per count above zero, in the fixed order paused, merging, waiting, fixing. The four separate counts of the change `phone-merge-queue-chips` go away, so there is one source. The text and the attention mark stay.
- The phone core's `merge_queue_row` exposes that list in place of the four counts. The app draws the list as it comes. It no longer filters or orders.
- The desktop's row draws the same list: after the title, one chip per item, an icon and the number, with no words. Paused and fixing are in the warning color, merging in the accent color, waiting muted. With no chip the row shows the core's text: "Empty", or "Empty - last merge <ago>".
- The desktop toggle's accessible name holds the summary as words: "Merge queue, 2 merging, 1 waiting".

Not part of this change: the remote protocol. The phone still has no merged list, so its empty row reads "Empty" with no time.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `merge-queue`: the desktop row's summary is the chips; the words are its accessible name and the text of an empty queue.
- `remote-client-core`: `merge_queue_row` has the chip list of the shared summary.
- `ios-app`: the row draws the core's chip list as it comes.

## Impact

- `crates/pi-client-core/src/merge_queue.rs`, `crates/pi-client-wasm/src/merge_queue.rs`, `crates/pi-remote-core` (`view.rs`, `merge_queue.rs`), and their tests.
- `apps/desktop/contracts/client-core.ts`, `apps/desktop/src/features/merge-queue/merge-queue-section.tsx`, `apps/desktop/src/styles/merge-queue.css`, `apps/desktop/src/ui/icons.tsx` (new `PauseIcon` and `WrenchIcon`), `apps/desktop/tests/core/merge-queue.spec.ts`.
- `apps/ios/Pi/Views/MergeQueueSection.swift`.
