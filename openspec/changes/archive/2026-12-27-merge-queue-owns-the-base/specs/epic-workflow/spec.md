## REMOVED Requirements

### Requirement: A workflow lead's safe pull request is merged without a card

**Reason**: The join no longer waits for the checks or for a branch without conflicts, so the requirement and its scenario are replaced by "A workflow lead's open pull request joins the merge queue without a card".

**Migration**: None. The same tests cover the new requirement under new names.

## ADDED Requirements

### Requirement: A workflow lead's open pull request joins the merge queue without a card

For a lead with the flag `pi-gui-workflow-lead`, starting the workflow SHALL be the standing approval to merge. When its run settles at monitor with a pull request that is open and not a draft and no open blocking finding, whatever its checks say, the plugin SHALL record a merge approval without archive, emit one `pi-gui:merge-queue-join`, send one displayed `merge-queued` message with no turn, and show no card. Otherwise, or after the user removed it from the queue, it SHALL do none of these. Other leads follow the merge card rules.

#### Scenario: A workflow lead's open pull request joins the merge queue with no card, and one with an open blocking finding does not

- **WHEN** the lifecycle plugin runs leads at stage monitor whose fake `gh` reports PR #21: a lead with the flag `pi-gui-workflow-lead`, the pull request open, not a draft, mergeable, with one passed check, and a review log whose only finding is closed, whose run settles twice, and once more after its session is reopened; the same with one failed check; the same with one check still in progress; the same with an open `- [ ] BLOCKING:` finding in the review log; and a lead without the flag with the ready pull request
- **THEN** the first lead's task state records a merge approval for 21 without archive, `pi-gui:merge-queue-join` was emitted exactly once for it with `pr` 21, it got exactly one `merge-queued` message, displayed, not starting a turn and containing "PR #21", and it got no card and no `merge-approved` message
- **AND** the leads with the failed check and the check in progress each got exactly one `merge-queued` message, one join and no card
- **AND** the lead with the open finding got no message, no join and no card
- **AND** the lead without the flag got the card "PR #21 is ready. Merge it?", no message and no join
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "a workflow lead's open pull request joins the merge queue with no card, and one with an open blocking finding does not"`

#### Scenario: A workflow lead's open pull request joins the merge queue before its checks pass

- **WHEN** a lead with the flag `pi-gui-workflow-lead` settles twice at monitor while its fake `gh` reports PR #21 open, not a draft, with one check in progress; and another such lead settles while its pull request is a draft
- **THEN** the first emitted `pi-gui:merge-queue-join` exactly once and its task state records a merge approval for 21 without archive
- **AND** the second emitted no join and records no merge approval
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-queue.test.ts "a workflow lead's open pull request joins the merge queue before its checks pass"`
