## ADDED Requirements

### Requirement: A lead question's outcome is recorded in the workflow thread once

When a lead question that was mirrored into the workflow thread ends with an answer, a cancel or a timeout, the workflow thread SHALL get exactly one outcome record for it. Any later outcome event for the same question SHALL write nothing, including the event that the workflow thread's own outcome copy fires. The question itself SHALL still be recorded once, and an open question that stays pending after its outcome SHALL NOT be recorded again.

#### Scenario: A second outcome event for the same question writes nothing

- **WHEN** the workflow owner has mirrored the lead questions "first" and "second" into the workflow thread "wf-1", then gets the outcome "closed" for "first" three times without waiting between the calls (once from the lead and twice more as echoes of the copy in "wf-1"), and then gets the outcome "closed" for "second" once
- **THEN** `appendQuestionRecord` was called exactly four times, in this order, all for "wf-1": "first" asked, "second" asked, "first" closed, "second" closed
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "a lead question's outcome is recorded once"`

#### Scenario: The question and its first outcome are still recorded once

- **WHEN** the workflow owner mirrors the lead question "first", gets its outcome "closed", and then mirrors again while "first" is still pending next to a new question "second"
- **THEN** the writes are exactly: "first" asked, "first" closed, "second" asked, all for "wf-1"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "a lead question still pending after its outcome is not recorded again"`
