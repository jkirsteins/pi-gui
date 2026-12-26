## MODIFIED Requirements

### Requirement: On Lead decides for Merge a safe pull request is merged without the merge card

When the task lead's `merge` type is "lead" and the monitor settle finds the pull request safe (open, ready, no conflicts, every check passed, no open blocking finding) and the user has not removed it from the merge queue, the plugin SHALL show no merge card, record the merge approval as made by the lead, post a decision entry, emit `pi-gui:merge-queue-join` and send one displayed `merge-queued` message that starts no turn. A merge approval made by the lead SHALL NOT approve Done.

#### Scenario: On Lead decides for merge a safe pull request is merged without the merge card

- **WHEN** a task lead in monitor with `merge` on "lead" and `done` on "ask" settles while its pull request #21 is ready and the review log has no open blocking finding, then settles again, and later calls `set_stage` to done after the merge
- **THEN** no merge card is shown, the task state holds the merge approval `{ pr: 21, archive: false, by: "lead" }`, one `pi-gui.decision` entry for `merge` names PR #21 and is decided by the lead, `pi-gui:merge-queue-join` was emitted once with `pr` 21, and exactly one `merge-queued` message was sent, not set to start a turn, also after the second settle; no `merge-approved` message was sent
- **AND** the `set_stage` call to done shows the Done card, whose title starts with "PR #21 merged into main by the lead's decision."
- **AND** with an open blocking finding in the review log, the settle shows no merge card, posts no entry, emits no join and sends no message
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "on Lead decides for merge a safe pull request is merged without the merge card"`

## ADDED Requirements

### Requirement: A lead's merge approval stands in the merge queue

A merge approval made by the lead SHALL stand while the task is in the merge queue. A later settle with the lead still deciding merges SHALL post no decision entry, send no message, emit no join and keep the approval, also while the pull request is not ready or a blocking finding is open.

#### Scenario: A lead's merge approval stands in the merge queue while the pull request is not ready

- **WHEN** a task lead in monitor with `merge` on "lead" settles while PR #21 is ready with no open blocking finding; then settles while a check of PR #21 is in progress; then the review log gets an open `- [ ] BLOCKING:` finding, PR #21 is ready again, and the lead settles
- **THEN** in all exactly one `merge-queued` message was sent, one `pi-gui.decision` entry was posted and `pi-gui:merge-queue-join` was emitted once
- **AND** after the last settle the task state still holds the merge approval `{ pr: 21, archive: false, by: "lead" }`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "a lead's merge approval stands in the merge queue while the pull request is not ready"`

### Requirement: A user's merge card answer replaces a lead's merge approval

When a lead's merge approval is saved and the lead no longer decides merges, a ready settle SHALL offer the merge card. A Merge answer SHALL replace the lead's approval with the user's, emit the join again, which keeps the task's place in the queue, and send the card's `merge-queued` message. That approval SHALL approve Done like any merge card answer.

#### Scenario: A user's merge card answer replaces a saved lead approval

- **WHEN** a task lead in monitor with `merge` on "lead" settles while PR #21 is ready, so its approval is saved as made by the lead; then the lead's `merge` type changes to "ask", the lead settles again, and the merge card is answered "Merge, keep open"; then `gh` reports PR #21 merged and the lead calls `set_stage` to done
- **THEN** exactly one merge card "PR #21 is ready. Merge it?" was shown
- **AND** after the answer the task state holds the merge approval `{ pr: 21, archive: false }` with no `by`, two `merge-queued` messages were sent in all, the second containing "The user approved merging PR #21 from the merge card", and `pi-gui:merge-queue-join` was emitted twice with `pr` 21
- **AND** the `set_stage` reply contains "Done was approved on the merge card"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "a user's merge card answer replaces a saved lead approval"`
