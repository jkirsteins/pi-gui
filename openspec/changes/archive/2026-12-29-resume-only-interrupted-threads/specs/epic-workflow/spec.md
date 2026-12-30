## ADDED Requirements

### Requirement: A card shown again after a launch is sent and recorded once

A card shown again after a launch SHALL NOT be sent again to the entry point's agent, and SHALL NOT be recorded again in the entry point. `answer_subtask_question` and the user SHALL answer it as before, and the outcome of a card recorded in the entry point SHALL be recorded there.

#### Scenario: A lead's card shown again after a launch is not sent or recorded again

- **WHEN** the workflow owner runs over a fake host where workflow W1's `question` setting is "lead" and its lead L1 has an open `select` card marked `askUser` and `restored` (id q1) and an open confirmation "Approve design: A" with `decisionType` "design", marked `restored` (id d1), and the relay and the recording run twice
- **THEN** W1's thread got no message and no question record
- **AND** answering q1 from W1's thread with "Postgres" answers exactly L1's card q1 with the value "Postgres"
- **AND** after d1 is answered with Confirm, W1's thread gets exactly one record write for d1, and it is the outcome "Confirm"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "a lead's card shown again after a launch is not sent or recorded again"`
