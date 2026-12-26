## Why

The phone and the desktop should share one information layout. The desktop's right side panel has an Intent tab in every thread and a Workflow tab in an epic workflow thread. The phone shows the intent only behind an "Intent" button, and only when the desktop sent an intent. The workflow board exists only on the desktop. The user wants the phone's thread screen to get a side panel with the same tabs, in the same order, with the same content. There is no backlog task; the user chose to continue without one.

## What Changes

- iPhone app: every thread screen shows a side panel button (a sidebar icon, top right). It replaces the "Intent" button. It opens a sheet with a row of tabs.
  - "Intent" is always the first tab. A thread with no intent shows the desktop's line "No intent yet. It shows the first message once there is one.".
  - An epic workflow thread also gets a second tab, "Workflow". It shows the workflow board: the title, the summary (counts, progress and slots in use), the "needs you" and "failed" list, the steps with their names, markers, progress and "after" hints, each subtask's ID, title, status text and error, the fold for done rows, and the "Designs ready for approval" block with its approve button. Other threads have no Workflow tab.
  - The sheet of a workflow thread opens on the Workflow tab, as the desktop does.
  - Tapping a subtask row or a list item closes the sheet and opens that subtask's lead.
  - The approve button answers every listed design approval as confirmed, the same cards the desktop button answers.
  - The open sheet follows live changes.
- Desktop: the board's content moves into one shared, pure function in `apps/desktop/contracts/workflow-board.ts`. The desktop board draws from it, and the phone projection sends what it returns. No desktop behaviour changes.
- Remote protocol: `state_snapshot` and `state_change` gain an optional `workflow`, the board of the subscribed workflow thread. Like `intent`, it needs no new protocol version: a peer that does not know it ignores it. Approving uses the existing `answer` command.
- Phone core (`crates/pi-remote-core`): the open thread's view always carries an intent (the empty one when the desktop sent none). It gains the open workflow thread's board, with every text ready to show, and an `ApproveDesigns` event.
- Demo: "Run epic TASK-30" gets a board. It has a design waiting for approval, and approving it updates the board. No other demo thread gets a board. "Ship the docs" holds no user message, so its Intent tab shows the empty line.
- Thread list: a workflow thread's row shows the desktop sidebar's progress line ("1 of 6 merged - 1 needs you - 1 failed") under its title, updating live. The protocol field `workflow_progress`, the desktop projection, the core row field and the iOS row already came with PR #243 on `jk`. This change merges `jk` and makes the demo epic row show the progress of this change's demo board, so that approving its design updates the row.
- iOS test tooling (`apps/ios/scripts/ios.mjs`): the iOS UI test checks above hung on a stuck simulator, and parallel runs in one worktree shared one simulator. `ios.mjs test` now takes a lock per worktree, so parallel runs wait their turn. Its `simctl` calls have time limits, and a simulator that does not answer is replaced. This is test tooling the checks need, not product behaviour. One scenario covers it.
- Demo UI tests: three demo tests also failed on clean `jk`. `testTaskPillsAndReadOnlyWorker`, `testWorkerPillsShowTheirModelMark` and `testQuietMarksShowOnRowsAndPills` tapped rows that were off screen, after `jk` added demo rows above "Run epic TASK-30". The tests now bring a row on screen before they open it and check that the right thread opened, and the whole demo test suite passes on this branch. The app was not at fault.

Out of scope: the desktop side panel itself, the phone's pill row, the transcript and cards on both apps, and the other desktop tabs (Review, Files, Terminal, extension tabs).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-protocol`: the optional `workflow` board of `state_snapshot` and `state_change`.
- `desktop-remote-api`: the phone gets the open workflow thread's board as the desktop computes it, and the board is cut to fit.
- `remote-client-core`: the open thread's view always has an intent, carries the workflow board, and approves designs.
- `ios-app`: the side panel button and sheet with the Intent and Workflow tabs replace the Intent button and sheet. UI test runs of one worktree take turns, and a simulator that does not answer is replaced instead of kept. The demo epic row's progress line matches its board and follows an approval.

## Impact

- Desktop: new `apps/desktop/contracts/workflow-board.ts`; `apps/desktop/src/features/workflows/workflow-board.tsx` draws from it; `apps/desktop/electron/remote/phone-projection.ts` and `phone-view.ts`.
- Protocol: `crates/pi-remote-protocol/src/envelope.rs`, `src/lib.rs`, the README, the generated TypeScript and Swift types, and every `StateSnapshot` and `StateChange` struct literal in the crates' tests, the demo and `crates/pi-remote-node`.
- Core: `crates/pi-remote-core/src/mirror.rs`, `view.rs`, `app.rs`, `images.rs`, `demo.rs`, new test `tests/workflow_board.rs`, and `tests/intent.rs`.
- iOS: `apps/ios/Pi/Views/ThreadScreen.swift`; new `SidePanelSheet.swift` and `WorkflowPane.swift`; `IntentSheet.swift` becomes the Intent tab's `IntentPane`; new UI tests `apps/ios/PiUITests/DemoTests+SidePanel.swift`; `DemoTests+Intent.swift` and `LayoutTests.swift` use the new button.
- iOS test tooling: `apps/ios/scripts/ios.mjs` (the test lock and the simulator time limits of design.md, Decision 8).
- Demo row progress: `crates/pi-remote-core/src/demo.rs` (the `workflow_progress` of "Run epic TASK-30") and `apps/ios/PiUITests/DemoTests+Pills.swift` (`testWorkflowRowsShowTheTagAndProgress`). This needs `jk` merged into the branch first.
- Demo UI tests: `apps/ios/PiUITests/DemoTests.swift` (`openThread`, a new shared `revealRow`), and the private scroll helpers in `DemoTests+Intent.swift`, `DemoTests+Pills.swift`, `DemoTests+QuietMarks.swift` and `DemoTests+Queue.swift`, which go away.
- No new dependency. No protocol version change. No change to the lifecycle plugin.
