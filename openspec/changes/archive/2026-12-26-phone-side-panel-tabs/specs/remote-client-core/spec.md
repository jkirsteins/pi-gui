## MODIFIED Requirements

### Requirement: The open thread's view carries its intent

The open thread's view SHALL always carry an intent: the open thread's intent as rendered markdown, with the note "Not confirmed yet." for an unconfirmed task. With no message, or with no intent from the desktop, it SHALL be the empty intent: the note "No intent yet. It shows the first message once there is one." and no blocks. It SHALL follow every change, show only the open thread's intent, and draw its diagrams like transcript diagrams.

#### Scenario: The open thread shows its intent and follows changes

- **WHEN** the online core with thread T open gets a snapshot for T whose `intent` is `{ kind: unconfirmed, text: "Show the **goal**." }`; then a change whose `intent` is `{ kind: understanding, text: "## Goal\n\nShow it.\n\n```mermaid\nflowchart TD\n  A-->B\n```" }`; then a change without `intent`; then a change whose `intent` is `{ kind: empty }`; then the user opens thread U; then a snapshot for U without `intent` arrives
- **THEN** after the snapshot, the view's `intent` has kind unconfirmed, the note "Not confirmed yet." and one paragraph block whose text is "Show the goal." with "goal" bold
- **AND** after the first change it has kind understanding, no note, a heading block "Goal", a paragraph "Show it." and a diagram block whose key is `diagram::key("flowchart TD\n  A-->B")`
- **AND** after the change without `intent` it is unchanged
- **AND** after the `empty` change it has kind empty, the note "No intent yet. It shows the first message once there is one." and no blocks
- **AND** with U open, before and after U's snapshot, the view's `intent` is the empty intent
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core intent the_open_thread_shows_its_intent_and_follows_changes`

#### Scenario: An intent change for the old thread does not reach a newly opened one

- **WHEN** the online core with thread A open applies A's snapshot with `intent` `{ kind: message, text: "A goal" }`; then the user opens thread B; then, before B's snapshot, a change arrives on the current `base` whose `intent` is `{ kind: understanding, text: "A confirmed" }`; then B's snapshot arrives with `intent` `{ kind: message, text: "B goal" }`
- **THEN** after the change, with B open, the view's `intent` is the empty intent
- **AND** after B's snapshot, the view's `intent` has kind message and one paragraph block "B goal"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core intent an_intent_change_for_the_old_thread_does_not_reach_a_new_one`

#### Scenario: A diagram in the intent draws like a transcript diagram

- **WHEN** thread T is open with no reply that holds a diagram, and a snapshot gives T the `intent` `{ kind: understanding, text: "```mermaid\nflowchart TD\n  A-->B\n```" }`; the shell sends `Appearance` light and `LoadImage` for the diagram's key
- **THEN** that key's image state is ready and the shell gets one image effect for it whose bytes start with the PNG signature
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core intent a_diagram_in_the_intent_draws_like_a_transcript_diagram`

## ADDED Requirements

### Requirement: The open workflow thread's view carries its board

When the desktop sends a board for the open thread, the view SHALL carry it with every text ready to show, worded like the desktop board, and with the approval messages as rendered markdown. It SHALL follow every change. A change for the old thread SHALL NOT reach a newly opened one. A thread with no board SHALL have none. Texts and fields are in design.md, Decision 5.

#### Scenario: The open workflow thread shows its board and follows changes

- **WHEN** the online core with thread W open gets a snapshot for W whose `workflow` is the board of "The phone gets the workflow board as the desktop computes it, live" (desktop-remote-api), with L as `"ws:lead"`
- **THEN** the view's `workflow` has the title "Workflow: TASK-1", the done text "1 of 6 done" with `merged` 1 and `total` 6, the counts ["1 needs you", "1 failed"] and the slots text "1 of 1 slots in use"
- **AND** its attention items are ("TASK-1.3 failed", "Third", kind failed, no lead) and ("TASK-1.1 needs you", "First", kind needs you, lead "ws:lead")
- **AND** step 1 has the number 1, the name "Plans", no "after" text, the progress "1 of 3 done", `complete` false, the fold "1 done", and the rows TASK-1.1 "Needs you", TASK-1.2 "Done" folded, and TASK-1.3 "Failed" with the error "Gate failed."; only TASK-1.2 is folded
- **AND** step 2 has the name "Checkout", the "after" text "after TASK-1.1", the progress "0 of 3 done", no fold and no folded row
- **AND** the designs block has one approval titled "First" whose blocks are one paragraph "Two scenarios.", the button "Approve 1 design", not approving and no error
- **WHEN** a change brings a board whose "Plans" rows are all `done` and which has two approvals
- **THEN** step 1 has `complete` true, the progress "3 of 3 done" and no fold, and the button reads "Approve 2 designs"
- **WHEN** the user opens thread U; then, before U's snapshot, a change on the current `base` brings a board; then U's snapshot arrives without `workflow`
- **THEN** with U open the view has no `workflow`, before and after U's snapshot
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core workflow_board the_open_workflow_thread_shows_its_board_and_follows_changes`

### Requirement: The user approves the listed designs from the board

`ApproveDesigns` SHALL send one `answer` with option 0 and no text for each listed approval, to the approval's own thread and card. While any of them waits, or while the view is stale, it SHALL send nothing, and the designs block SHALL show that it is approving. A refused answer SHALL show the desktop's error in the designs block, not in the composer. Opening another thread SHALL clear that error.

#### Scenario: Approve designs answers each listed design through its own lead

- **WHEN** the online core with W open shows a board with the approvals (thread "ws:l1", card "r1") and (thread "ws:l2", card "r2"), and the user sends `ApproveDesigns`
- **THEN** the core sends a command for thread "ws:l1" with `answer` (card "r1", option 0, no text) and one for thread "ws:l2" with `answer` (card "r2", option 0, no text), and the designs block shows approving
- **AND** a second `ApproveDesigns` while they wait sends nothing
- **WHEN** the result for "r1" is ok and the result for "r2" is refused with "This card is already closed."
- **THEN** the designs block is no longer approving and shows the error "This card is already closed.", and the composer has no error
- **WHEN** the user opens thread U and then W again, and W's snapshot arrives with the same board
- **THEN** the designs block has no error
- **WHEN** the desktop goes offline, so the view is stale, and the user sends `ApproveDesigns`
- **THEN** the core sends nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core workflow_board approve_designs_answers_each_listed_design_through_its_own_lead`
