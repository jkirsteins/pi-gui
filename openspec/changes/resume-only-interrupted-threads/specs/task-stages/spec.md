## ADDED Requirements

### Requirement: An answer on a merge card shown again acts like one on the live card

When a lead receives pi-gui's message with the answer to a merge card "PR #N is ready. Merge it?" shown again after a launch, the plugin SHALL update the task state as for the live card, and send no message: "Merge and archive" and "Merge, keep open" record the merge approval for N, with archive true and false; "Not yet" removes it. Nothing else SHALL change the approval.

#### Scenario: A merge answer on a merge card shown again records the approval

- **WHEN** a lead at stage monitor receives, as a finished message, the thread message from pi-gui with the answer "Merge and archive" to the card "PR #21 is ready. Merge it?" shown again
- **THEN** the task state records the merge approval for PR #21 with archive true, and the plugin sent no message
- **AND** after a second such message with the answer "Not yet", the task state records no merge approval
- **AND** after such messages with the answer "Merge, keep open" to the card "Which database?", with no answer, and with the answer "Merge, keep open" to "PR #21 is ready. Merge it?" received by a worker thread in the same task, the task state records no merge approval
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "a merge answer on a merge card shown again records the approval"`
