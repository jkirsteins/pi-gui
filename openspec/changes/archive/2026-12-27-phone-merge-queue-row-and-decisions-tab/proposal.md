## Why

Two things on the phone's thread screens are wrong for the user.

- The Merge queue section shows only while the queue holds a lane, and it lists every lane, always open. The user said: "it only appears when an item is in it". The desktop already shows one row that is always there, closed, with a one-line summary.
- The thread screen's top bar holds a "Decisions" text button next to the side panel icon. On a phone the two fight for space and the header looks broken. The user decided: "Put decisions in the sidebar as a new tab".

No backlog task is linked; the user asked for this change directly.

## What Changes

- The thread list always shows one "Merge queue" row above the projects, also when the queue is empty. It is closed at first and shows the title and the summary. A tap opens it and shows the lanes as before. Another tap closes it. The open state is not saved.
- The summary and its attention mark come from the shared client core (`pi_client_core::merge_queue`), the same rule and words as the desktop: "Empty" for no lane, else "Lane paused" or "<n> lanes paused", "<n> merging", "<n> waiting", "<n> fixing".
- A refused Leave queue or Resume stays visible when the row is closed.
- A queued thread's stage badge shows the desktop's queue mark: the place, "Head" or "Fixing".
- The "Decisions" button leaves the thread screen's top bar. The side panel gets a "Decisions" tab, only in a thread that has decisions. It shows the same rows as the sheet did.
- The project's "Lead decisions" sheet of the thread list does not change.

Not part of this change:

- The remote protocol and its version do not change. It carries no merged records, so the phone shows no "Recently merged" list and no "Empty - last merge <ago>" text. An empty queue reads "Empty".
- The core's `OpenThreadDecisions` and `CloseDecisions` events do not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-client-core`: the view has the Merge queue row and the queue mark of a thread row, and the event `ToggleMergeQueue`.
- `ios-app`: the Merge queue row always shows and opens on a tap; the thread's decisions are a tab of the side panel.

## Impact

- `crates/pi-remote-core`: `merge_queue.rs`, `view.rs`, `effects.rs`, `app.rs`, `mirror.rs`, and `tests/merge_queue.rs`.
- `apps/ios/Pi/Views`: `MergeQueueSection.swift`, `ThreadListView.swift`, `ThreadRowView.swift`, `SidePanelSheet.swift`, `DecisionsSheet.swift`, `ThreadScreen.swift`.
- `apps/ios/PiUITests`: `DesktopE2ETests+MergeQueue.swift`, `DesktopE2ETests+Glass.swift`, `DesktopE2ETests+Decisions.swift` (new), `DesktopE2ETests.swift`.
- `apps/desktop/tests/production/ios-app.spec.ts`: the merge queue test opens the desktop's Merge queue row, which is closed since the change `merge-queue-always-visible`, before it reads its task rows.
- The phone side panel had no UI test since the demo mode was retired. Two end-to-end tests now open it: the glass shell test (a plain thread) and the worker card test (a task lead).
