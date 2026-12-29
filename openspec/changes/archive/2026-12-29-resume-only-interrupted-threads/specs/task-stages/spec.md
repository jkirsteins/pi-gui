## ADDED Requirements

### Requirement: An answer on a merge card shown again acts like one on the live card

When a lead at stage monitor receives pi-gui's message with the answer to a merge card "PR #N is ready. Merge it?" shown again after a launch, the plugin SHALL act as for the live card, with no note: "Merge and archive" and "Merge, keep open" put the open pull request N in the merge queue with archive true and false; "Not yet" removes a recorded merge approval. Nothing else SHALL change the approval.

#### Scenario: A merge answer on a merge card shown again joins the merge queue

- **WHEN** a lead at stage monitor whose fake `gh` reports PR #21 as OPEN receives, as a finished message, pi-gui's message with the answer "Merge and archive" to the card "PR #21 is ready. Merge it?" shown again
- **THEN** the task state records the merge approval for PR #21 with archive true, and the plugin emitted one merge queue join event for PR #21
- **AND** after a second such message with the answer "Not yet", the task state records no merge approval
- **AND** after such messages with the answer "Merge, keep open" to the card "Which database?", with no answer, and with the answer "Merge, keep open" to "PR #21 is ready. Merge it?" received by a worker thread in the same task, the task state records no merge approval and no further join event was emitted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "a merge answer on a merge card shown again joins the merge queue"`
