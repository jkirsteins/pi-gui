## MODIFIED Requirements

### Requirement: A workflow lead's safe pull request is merged without a card

For a lead with the flag `pi-gui-workflow-lead`, starting the workflow SHALL count as the user's standing approval to merge. When its run settles at monitor, its pull request is open, ready, without conflicts or failing or pending checks, and the review log has no open blocking finding, the lifecycle plugin SHALL send it one displayed `merge-approved` message that starts a turn, and no card. Otherwise it SHALL send nothing. Other leads follow the merge card rules.

#### Scenario: A workflow lead's ready, green pull request is merged with no card, and a blocked one is not

- **WHEN** the lifecycle plugin runs leads at stage monitor whose fake `gh` reports PR #21: a lead with the flag `pi-gui-workflow-lead`, the pull request open, not a draft, mergeable, with one passed check, and a review log whose only finding is closed, whose run settles twice, and once more after its session is reopened; the same with one failed check; the same with one check still in progress; the same with an open `- [ ] BLOCKING:` finding in the review log; and a lead without the flag with the ready pull request
- **THEN** the first lead got exactly one `merge-approved` message, displayed, starting a turn and containing "PR #21", and no card
- **AND** the leads with the failed check, the check in progress and the open finding got no message and no card
- **AND** the lead without the flag got the card "PR #21 is ready. Merge it?" and no message
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "a workflow lead's ready, green pull request is merged with no card, and a blocked one is not"`

