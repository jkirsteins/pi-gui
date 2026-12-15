## MODIFIED Requirements

### Requirement: The gate counts turns and keeps the thread's own state

When the limit is on, a gate SHALL count turns running at once across all projects. A thread holds a slot while its turn runs with no question open for the user, and from a granted start until it runs. Waiting starts SHALL be granted oldest task first (see "Waiting starts go to the oldest started task first"). A start to a running thread SHALL need no slot. Starts the user makes SHALL pass at once and count, except in a paused tree. Holding a start SHALL NOT change a thread's status or queue.

#### Scenario: Who holds a slot and who gets the next one

- **WHEN** the limit is 2, thread A runs, thread B runs with a question open, thread C is idle, and agent starts are requested for D, then E, then D again
- **THEN** the first start for D is granted at once and holds a slot before D runs, the start for E is held with the reason "slot", and the second start for D waits without a reason and passes without a slot once D runs
- **AND** while E is held, a start for a message the user queued in C is granted at once
- **AND** after B's question closes while B's turn still runs, the ends of A's and D's turns leave E held, because B and C's granted start hold both slots before C runs
- **AND** after C runs and its turn ends, E is granted
- **AND** no thread's status or queued messages changed when a start was held or granted
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/turn-gate.spec.ts -g "the gate counts running turns without an open question and grants held starts in order"`
