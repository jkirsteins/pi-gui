## ADDED Requirements

### Requirement: The view shows the merge queue and gates its actions

`ViewModel.merge_queue` SHALL follow the desktop's `merge_queue`, and each `ThreadRow.merge_status` its summary's `merge_status`, from snapshots and changes. `ThreadView.merge_queue` SHALL show the open thread's place: lane label, status text, head and step start. `LeaveMergeQueue` and `ResumeMergeLane` SHALL be offered and send their command only in the demo or online on a fresh view of a version 13 desktop, with no merge queue command pending. A refusal SHALL show as `merge_queue_error`.

#### Scenario: The merge queue follows the desktop and its actions are gated

- **WHEN** a version 13 desktop is online and its snapshot's `merge_queue` holds the lane "acme/widgets:jk" with A (`w1:a`, position 1, head, "Updating the branch"), B (`w1:b`, position 2, "Waiting for its turn") and E (`w1:e`, no position, "Fixing CI"), and the paused lane "acme/old:jk" with `paused_text` "Paused after 3 ejects in a row"; the summaries of A, B and E carry `merge_status` "Approved for merge - updating with base", "Approved for merge - 2 of 2 in queue" and "Approved for merge - fixing CI", and a plain thread P has none; and the phone opens thread `w1:b`
- **THEN** `merge_queue` holds both lanes in that order with their entries; A, B and E have `can_leave` true; the old lane has `can_resume` true and the widgets lane `can_resume` false
- **AND** the rows of A, B and E have those `merge_status` texts and the row of P has none
- **AND** `ThreadView.merge_queue` has the label "acme/widgets into jk", the status text "Approved for merge - 2 of 2 in queue" and head false
- **AND** `LeaveMergeQueue` for `w1:b` sends one `command` with `leave_merge_queue` for `w1:b`, and while it waits every `can_leave` and `can_resume` is false; when the desktop refuses with "This task is not in the merge queue.", `merge_queue_error` is that text
- **AND** `ResumeMergeLane` for "acme/old:jk" sends one `resume_merge_lane` for that lane
- **AND** a change whose `merge_queue` holds only the widgets lane with A and E, and whose `threads` hold B with no `merge_status`, leaves only that lane in the view, B's row has no `merge_status`, and `ThreadView.merge_queue` is none
- **AND** on an online version 12 desktop and on a stale view of a version 13 desktop the lanes show with every `can_leave` and `can_resume` false, and both events send nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core merge_queue the_merge_queue_follows_the_desktop_and_its_actions_are_gated`
