## MODIFIED Requirements

### Requirement: The view shows the merge queue and gates its actions

`ViewModel.merge_queue` SHALL follow the desktop's `merge_queue`, and each `ThreadRow.merge_status` its summary's `merge_status`, from snapshots and changes. `ThreadView.merge_queue` SHALL show the open thread's place: lane label, status text, head and step start. `LeaveMergeQueue` and `ResumeMergeLane` SHALL be offered and send their command only online on a fresh view of a desktop on version 14 or higher, with no merge queue command pending. A refusal SHALL show as `merge_queue_error`.

`ViewModel.merge_queue_row` SHALL always be there. Its `summary_text` and `attention` SHALL come from the shared client core's Merge queue row (`pi_client_core::merge_queue`) over the lanes, with no merged records: a lane with activity Paused is paused, a head task is merging, a task with no position is fixing, and every other task waits. So `summary_text` is "Empty" for no lane; else the parts that are not zero, in this order, joined with ", ": "Lane paused" or "<n> lanes paused", "<n> merging", "<n> waiting", "<n> fixing". `attention` is true when a lane is paused or a task is being fixed. The row SHALL also carry `chips`, the chip list of the shared summary as it comes: one chip per count above zero, with its kind (`Paused` for lanes, `Merging`, `Waiting` and `Fixing` for tasks) and its count, in that order. Each entry of `merge_queue` SHALL carry `kind`, the chip that counts the task, from the same rule of the shared client core (`Entry::chip_kind`) that counts the chips: `Fixing` for a task with no position, else `Merging` for a head task, else `Waiting`, and never `Paused`. So the number of entries of a kind is the count of the chip of that kind. `open` SHALL start false, `ToggleMergeQueue` SHALL flip it, and it SHALL NOT be saved or sent. The row of a thread that is in a lane SHALL carry `queue_mark` from the shared client core's `mark`: the text "Fixing" with `attention` true, "Head", or the place.

#### Scenario: The merge queue follows the desktop and its actions are gated

- **WHEN** a version 14 desktop is online and its snapshot's `merge_queue` holds the lane "acme/widgets:jk" with A (`w1:a`, position 1, head, "Updating the branch"), B (`w1:b`, position 2, "Waiting for its turn") and E (`w1:e`, no position, "Fixing CI"), and the paused lane "acme/old:jk" with `paused_text` "Paused after 3 ejects in a row"; the summaries of A, B and E carry `merge_status` "Approved for merge - updating with base", "Approved for merge - 2 of 2 in queue" and "Approved for merge - fixing CI", and a plain thread P has none; and the phone opens thread `w1:b`
- **THEN** `merge_queue` holds both lanes in that order with their entries; A, B and E have `can_leave` true; the old lane has `can_resume` true and the widgets lane `can_resume` false
- **AND** the rows of A, B and E have those `merge_status` texts and the row of P has none
- **AND** `ThreadView.merge_queue` has the label "acme/widgets into jk", the status text "Approved for merge - 2 of 2 in queue" and head false
- **AND** `LeaveMergeQueue` for `w1:b` sends one `command` with `leave_merge_queue` for `w1:b`, and while it waits every `can_leave` and `can_resume` is false; when the desktop refuses with "This task is not in the merge queue.", `merge_queue_error` is that text
- **AND** `ResumeMergeLane` for "acme/old:jk" sends one `resume_merge_lane` for that lane
- **AND** a change whose `merge_queue` holds only the widgets lane with A and E, and whose `threads` hold B with no `merge_status`, leaves only that lane in the view, B's row has no `merge_status`, and `ThreadView.merge_queue` is none
- **AND** on an online version 13 desktop and on a stale view of a version 14 desktop the lanes show with every `can_leave` and `can_resume` false, and both events send nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core merge_queue the_merge_queue_follows_the_desktop_and_its_actions_are_gated`

#### Scenario: The Merge queue row is always there, shows the shared summary and opens on a toggle

- **WHEN** a desktop is online with no lane; then a second phone gets the lanes of the scenario "The merge queue follows the desktop and its actions are gated"; then a change leaves only the widgets lane with A (position 1, head) and B (position 2); then a change leaves only two paused lanes with no task
- **THEN** with no lane `merge_queue_row` has `summary_text` "Empty", `attention` false, no chip and `open` false; `ToggleMergeQueue` makes `open` true and a second one false, and both write nothing to the store and send nothing to the desktop
- **AND** with the lanes of the first scenario `summary_text` is "Lane paused, 1 merging, 1 waiting, 1 fixing", `attention` is true and the chips are paused 1, merging 1, waiting 1 and fixing 1, in that order; after `ToggleMergeQueue`, `open` is true and `merge_queue` still holds both lanes
- **AND** after the first change `summary_text` is "1 merging, 1 waiting", `attention` is false and the chips are merging 1 and waiting 1
- **AND** after the second change `summary_text` is "2 lanes paused", `attention` is true and the one chip is paused 2
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core merge_queue the_merge_queue_row_is_always_there_with_the_desktop_summary_and_opens_on_a_toggle`

#### Scenario: Each task has the kind its chip counts

- **WHEN** the phone has the lanes and threads of the scenario "The merge queue follows the desktop and its actions are gated"
- **THEN** the entries of `merge_queue` have the `kind` values `Merging` for A, `Waiting` for B and `Fixing` for E
- **AND** for each of `Merging`, `Waiting` and `Fixing` the number of entries of that kind equals the count of the chip of that kind in `merge_queue_row.chips`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core merge_queue each_task_has_the_kind_its_chip_counts`

#### Scenario: A queued thread's row carries the queue mark

- **WHEN** the phone has the lanes and threads of the scenario "The merge queue follows the desktop and its actions are gated"
- **THEN** the row of A has the `queue_mark` text "Head" with `attention` false, B's is "2" with `attention` false, and E's is "Fixing" with `attention` true
- **AND** the row of P has no `queue_mark`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core merge_queue a_queued_thread_row_carries_the_desktop_queue_mark`

#### Scenario: The shared summary carries the counts its text is built from

- **WHEN** the shared client core's `summary` runs over no lane, and then over three lanes: one active with a head task, two waiting tasks and one fixing task; one paused with a head task; and one paused with no task; and then over one lane with one fixing and one waiting task
- **THEN** for no lane the summary has no chip
- **AND** for the three lanes the text is "2 lanes paused, 2 merging, 2 waiting, 1 fixing" and the chips are paused 2, merging 2, waiting 2 and fixing 1, in that order
- **AND** for the one lane the chips are waiting 1 and fixing 1: a count of zero has no chip
- **Verified by:** `node scripts/check-cargo-test.mjs pi-client-core merge_queue summary_carries_the_counts_its_text_is_built_from`
