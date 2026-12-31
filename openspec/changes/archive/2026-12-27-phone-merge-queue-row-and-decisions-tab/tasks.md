## 1. Core: the Merge queue row

- [x] 1.1 Failing tests in `crates/pi-remote-core/tests/merge_queue.rs`: the row is there with no lane and reads "Empty"; it shows the shared summary and the attention mark; `ToggleMergeQueue` opens and closes it and saves nothing; a queued thread's row carries the queue mark
- [x] 1.2 `ViewModel.merge_queue_row` from `pi_client_core::merge_queue::MergeQueueRow`, with no merged records
- [x] 1.3 The event `ToggleMergeQueue`
- [x] 1.4 `ThreadRow.queue_mark` from `pi_client_core::merge_queue::mark`

## 2. App: the Merge queue row

- [x] 2.1 The thread list always shows the row; closed, it shows the title and the summary; a tap sends `ToggleMergeQueue`
- [x] 2.2 The lanes show only while the row is open; the error shows open or closed
- [x] 2.3 The stage badge of a queued thread shows the queue mark
- [x] 2.4 `testShowsMergeQueueLeavesAndResumes` checks the closed summary, the open lanes and the marks; `testGlassShell` checks the row of an empty queue
- [x] 2.5 Repair the merge queue end-to-end test: the desktop test opens the desktop's closed row before it reads its task rows; the app test waits for "Online" in the list's subtitle and taps the section only at the top of the list

## 3. App: Decisions in the side panel

- [x] 3.1 The rows of `DecisionsSheet` become the view `DecisionRows`
- [x] 3.2 The side panel has the tab "Decisions" when the thread can decide; it sends `OpenThreadDecisions` when the tab shows and `CloseDecisions` when the user leaves the tab or closes the panel
- [x] 3.3 The thread screen has no Decisions button and no Decisions sheet
- [x] 3.4 `testAnswersWorkerCard` pins and resets a decision in the tab of its task lead; `testGlassShell` checks that a plain thread has no tab

## 4. Checks

- [x] 4.1 `cargo test -p pi-remote-core -p pi-client-core`
- [x] 4.2 `node apps/ios/scripts/ios.mjs lint`
- [x] 4.3 The three end-to-end tests of `apps/desktop/tests/production/ios-app.spec.ts`: merge queue, glass shell, worker card
- [x] 4.4 `pnpm check` and the OpenSpec validation
