## MODIFIED Requirements

### Requirement: The workflow agent answers only its own leads' questions

pi-gui SHALL offer threads the tool `answer_subtask_question` (question id, answer, who decided, reason, and a cost and an impact for a self-made answer). It SHALL answer only an open card that goes to the caller's agent: a lead card of the caller's workflow, or a sub-thread card whose entry point is the caller. A choice takes the given text, a confirmation "Confirm" or "Decline". It SHALL refuse every other card and answer nothing. Each such card SHALL be sent once.

#### Scenario: Only the workflow's own lead questions are relayed and answered, once each

- **WHEN** the workflow owner runs over a fake host where workflow W1 has leads L1 and L2 and workflow W2 has lead L3; L1 has an open `select` card marked `askUser` (id q1) and an open confirm card "Approve design: A" (id d1); L2 has an open `select` card "PR #7 is ready. Merge it?" without the mark (id m1); L3 has an open `select` card marked `askUser` (id q3); and a thread in no workflow has an open `select` card marked `askUser` (id q9); and the relay runs twice
- **THEN** W1's thread got exactly one message, and it contains q1; W2's thread got exactly one message, and it contains q3; no message contains d1, m1 or q9
- **AND** answering from W1's thread with the ids d1, m1, q3 and q9 each returns a refusal and answers no card, and answering q1 with "Postgres" answers exactly L1's card q1 with the value "Postgres"
- **AND** when L1's runtime rejects the answer, answering q1 returns a refusal that contains the runtime's error, and q1 stays open
- **AND** when two answers to q1, "Postgres" and "SQLite", are started at the same time, exactly one is accepted, the other returns a refusal, L1's card q1 is answered once, and that answer is the accepted one
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "only the workflow's own lead questions are relayed and answered, once each"`
