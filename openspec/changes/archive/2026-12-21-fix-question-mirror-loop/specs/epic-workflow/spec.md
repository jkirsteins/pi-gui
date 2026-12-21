## ADDED Requirements

### Requirement: A lead question's outcome is recorded once in the workflow thread

When a workflow lead's question that is recorded in the workflow thread ends, pi-gui SHALL write its outcome into the workflow thread exactly once. pi-gui SHALL mirror an outcome only when the outcome comes from the lead that asked the question. The outcome event that the mirror write causes in the workflow thread SHALL NOT be mirrored again. An outcome that the lead reports again for a question whose outcome is already mirrored SHALL NOT be written again.

#### Scenario: Two answered lead questions are each recorded once

- **WHEN** a workflow W with thread "wf-1" has lead "L1" with open confirm cards "a" and "b", and the owner records both in "wf-1"
- **AND** each outcome write into a thread makes that thread report the same outcome back to the owner, as the session supervisor does
- **AND** "L1" reports the outcome "closed" for "a", another thread "X" reports the outcome "picked Yes" for "b", "L1" reports the outcome "closed" for "b", and after the echoes had time to arrive "L1" reports the outcome "closed" for "a" again
- **THEN** the writes into "wf-1" are exactly "a asked", "b asked", "a closed" and "b closed", with no "picked" write and no further write
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "two answered lead questions are each recorded once"`
