## ADDED Requirements

### Requirement: A lead's card shown again after a launch is sent and recorded once

A lead's card shown again after a launch SHALL NOT be sent to the workflow thread again, and a lead's card for the user SHALL NOT be recorded again in it. `answer_subtask_question` and the user SHALL answer it as before, and the outcome of a card for the user SHALL be recorded in the workflow thread.

#### Scenario: A lead's card shown again after a launch is not sent or recorded again

- **WHEN** the workflow owner runs over a fake host where workflow W1 has lead L1, and L1 has an open `select` card marked `askUser` and `restored` (id q1) and an open confirmation "Approve design: A" marked `restored` (id d1), and the relay and the recording run twice
- **THEN** W1's thread got no message and no question record
- **AND** answering q1 from W1's thread with "Postgres" answers exactly L1's card q1 with the value "Postgres"
- **AND** after d1 is answered with Confirm, W1's thread gets exactly one record write for d1, and it is the outcome "Confirm"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "a lead's card shown again after a launch is not sent or recorded again"`
