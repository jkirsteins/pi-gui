## ADDED Requirements

### Requirement: The phone gets the merge queue and each approved task's line

The phone view SHALL send the desktop's merge queue lanes in the snapshot, in the sidebar's order and with the sidebar's texts, and in a change each time they change. A change SHALL have no `merge_queue` field when the lanes did not change. Each entry's `thread` SHALL be `<workspace id>:<session id>` of the task's lead. A thread summary SHALL carry `merge_status`: the merge status line of the same row in the desktop sidebar model, and no key when the row has none.

#### Scenario: The phone view sends the merge queue and each change to it

- **WHEN** a test phone subscribes while the desktop state's merge queue holds the lane "acme/widgets into jk" with lead A (`w1:a`, the head at step updating), lead B (`w1:b`, waiting) and lead E (`w1:e`, fixing CI), and the paused lane "acme/old into jk" with no tasks; the state also has a lead L (`w1:l`) that is not queued
- **THEN** the snapshot's `merge_queue` holds the widgets lane with `activity` "active" and entries A (position 1, head, `step_text` "Updating the branch"), B (position 2, not head, `step_text` "Waiting for its turn") and E (no position, `step_text` "Fixing CI"), then the old lane with `activity` "paused", `paused_text` "Paused after 3 ejects in a row" and no entries
- **AND** the summaries of A, B and E have `merge_status` "Approved for merge - updating with base", "Approved for merge - 2 of 2 in queue" and "Approved for merge - fixing CI", each equal to the row's merge status line in `buildThreadSidebarModel` of the same state, and L's summary has no `merge_status` key
- **AND** after the state changes so that A is not queued and B is the head at step updating, and the store emits, the phone gets a change whose `merge_queue` holds the widgets lane with B (position 1, head) and E, then the old lane; the change carries A without `merge_status` and B with "Approved for merge - updating with base"
- **AND** a store emit that does not change the merge queue sends no `merge_queue` field
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-merge-queue.spec.ts -g "the phone view sends the merge queue and each change to it"`

### Requirement: The phone's merge queue commands run the desktop's actions

`leave_merge_queue` SHALL run the desktop's Leave queue for the command's thread, and `resume_merge_lane` SHALL run the desktop's Resume of the lane. A thread that is not in the queue SHALL get "This task is not in the merge queue.", and a lane that is not paused SHALL get "This lane is not paused.". A refused command SHALL change nothing.

#### Scenario: Phone merge queue commands take the desktop's paths

- **WHEN** the desktop's merge queue holds lead A (`w1:a`) and lead B (`w1:b`) in one lane and a paused lane "acme/old:jk", and the phone sends `leave_merge_queue` for `w1:b`, `resume_merge_lane` for "acme/old:jk", `leave_merge_queue` for `w1:c`, which is not queued, and `resume_merge_lane` for "acme/widgets:jk", which is not paused
- **THEN** the first two answers are `ok` true; B left the queue and the owner ran `/lifecycle-merge-queue-left removed` in B's lead exactly as for the desktop's Leave queue; and the old lane is no longer paused
- **AND** the third answer is "This task is not in the merge queue.", the fourth is "This lane is not paused.", and neither changed the queue
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-merge-queue.spec.ts -g "phone merge queue commands take the desktop's paths"`
