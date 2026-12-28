## MODIFIED Requirements

### Requirement: On Lead decides for Merge an open pull request joins the merge queue without the merge card

When the task lead's `merge` type is "lead" and the monitor settle finds the pull request open and not a draft, with no open blocking finding, and the user has not removed it from the merge queue, the plugin SHALL show no merge card. It SHALL record the approval as made by the lead, post a decision entry, emit `pi-gui:merge-queue-join` and send one `merge-queued` message that starts no turn, without waiting for the checks or the branch. This approval SHALL NOT approve Done.

#### Scenario: On Lead decides for merge an open pull request joins the merge queue before its checks pass

- **WHEN** a task lead in monitor with `merge` on "lead" and `done` on "ask" settles while its pull request #21 is open, not a draft, has one check in progress and conflicts with its base, and the review log has no open blocking finding, then settles again, and later calls `set_stage` to done after the merge
- **THEN** no merge card is shown, the task state holds the merge approval `{ pr: 21, archive: false, by: "lead" }`, one `pi-gui.decision` entry for `merge` is decided by the lead, says "Approved PR #21 for merge by the lead's decision" and gives as its reason "PR #21 is open, not a draft and has no open blocking finding. The merge queue merges it only when every required check passed on a commit that holds the latest base.", `pi-gui:merge-queue-join` was emitted once with `pr` 21, and exactly one `merge-queued` message was sent, not set to start a turn, also after the second settle; no `merge-approved` message was sent
- **AND** the `set_stage` call to done shows the Done card, whose title starts with "PR #21 merged into main by the lead's decision."
- **AND** with an open blocking finding in the review log, the settle shows no merge card, posts no entry, emits no join and sends no message
- **AND** with the pull request a draft, the settle shows no merge card, posts no entry, emits no join and records no merge approval
- **AND** with every type on "ask" and the same pull request, the settle shows no merge card and emits no join
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "on Lead decides for merge an open pull request joins the merge queue before its checks pass"`
