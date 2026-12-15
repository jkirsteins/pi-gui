## ADDED Requirements

### Requirement: Waiting starts go to the oldest started task first

A task SHALL be a top-level thread plus all its descendant child threads, at any depth. A task starts when one of its threads first runs or is granted a start. When a slot frees, the gate SHALL grant the waiting start of the task that started first. Starts of tasks that have not started SHALL come after, in the order their tasks first asked. Within one task, starts SHALL keep the order they asked. A slot that older tasks do not need SHALL go to a newer task at once.

#### Scenario: An older task's hand-off passes newer waiting starts

- **WHEN** the limit is 2, top-level thread A runs and then top-level thread B runs, A1 is a child of A and A11 is a child of A1, B1 is a child of B, and agent starts are requested in this order: B1, A11, new top-level thread N, new top-level thread M
- **THEN** all four starts wait with the reason "slot"
- **AND** after A's turn ends, A11 is granted, although B1 asked first
- **AND** after A11 runs and B's turn ends, B1 is granted before N
- **AND** after B1 runs and A11's turn ends, N is granted at once while A has no waiting start, and M still waits with the reason "slot"
- **AND** after N runs, the user's own message starts new top-level thread U, and an agent start for U1, a child of U, waits with the reason "slot"; when B1's turn ends nothing is granted, and when N's turn ends U1 is granted and M still waits with the reason "slot": a started task goes ahead of a task that has not started, even one that asked earlier
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/turn-gate.spec.ts -g "waiting starts go to the oldest started task first"`

### Requirement: A task keeps its place until its whole tree has been idle for 30 seconds

A task SHALL keep its place in the order while any of its threads runs (also with a question open for the user), waits at the gate, or has a queued message. When none of these holds for any of its threads, the task is idle. A task that has been idle for 30 seconds SHALL lose its place, even when it becomes busy again later. Its next start SHALL then count as a new start. An idle time shorter than 30 seconds SHALL NOT cost the place.

#### Scenario: Short gaps, open questions and queued messages keep the place, 30 idle seconds lose it

- **WHEN** the limit is 1, a fake clock reads 0 seconds, top-level thread A runs and then top-level thread B runs, and A's turn ends at 0 seconds; A1 to A4 are children of A, B1 to B3 are children of B, and C1 is a child of top-level thread C
- **THEN** at 20 seconds, agent starts for B1 and then A1 wait with the reason "slot", and when B's turn ends at 21 seconds, A1 is granted: 21 idle seconds did not cost A its place
- **AND** after A1 runs and opens a question at 22 seconds, B1 is granted and runs; at 100 seconds agent starts for B2 and then A2 wait, and when B1's turn ends while A1's question is still open, A2 is granted: a thread running with an open question kept A's place
- **AND** after A2 runs, A1's question closes and A1's turn ends, and at 110 seconds A2's turn ends with a message queued in A2, B2 is granted and runs; at 150 seconds agent starts for B3 and then A3 wait, and when B2's turn ends, A3 is granted: the queued message kept A's place for 40 seconds
- **AND** after A3 runs, and at 155 seconds the queued message is removed and A3's turn ends, B3 is granted, runs and ends at 156 seconds; after top-level thread C runs at 160 seconds and at 186 seconds agent starts for A4 and then C1 wait, when C's turn ends C1 is granted and A4 still waits with the reason "slot": after 31 idle seconds A4 counts as a start of a new task
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/turn-gate.spec.ts -g "a task keeps its place until its whole tree has been idle for 30 seconds"`

### Requirement: The load floor is set in Settings

The "Agent turns" Settings page SHALL show the number "Always allow at least" in the "Machine load" group. It SHALL be a whole number from 1 to 50, and a new profile SHALL start with 1. A value out of range SHALL NOT be saved, and the page SHALL say why. The value SHALL survive a restart. Saved settings without it SHALL load with 1.

#### Scenario: The floor defaults to 1, refuses a bad value and survives a restart

- **WHEN** the app starts with a new profile and the user opens Settings, then "Agent turns"
- **THEN** "Always allow at least" reads 1
- **AND** after the user enters 0 in "Always allow at least", the page shows "Always allow at least must be a whole number from 1 to 50", and after the user enters 2, the setting is saved as 2
- **AND** after the app restarts with the same profile, "Always allow at least" reads 2
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/turn-gate.spec.ts -g "the load floor setting defaults to 1, refuses a bad value and survives a restart"`

#### Scenario: Saved settings from before the floor load with the floor 1

- **WHEN** the app decodes saved UI state whose turn settings are only `cap: 3`
- **THEN** the turn settings are the defaults with `cap` 3 and `loadFloor` 1
- **AND** saved turn settings with `loadFloor` 4 decode with `loadFloor` 4, and saved turn settings with `loadFloor` 0, 51 or 2.5 are refused
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/turn-gate.spec.ts -g "saved turn settings without the load floor load with the floor 1"`

## MODIFIED Requirements

### Requirement: The gate counts turns and keeps the thread's own state

When the limit is on, a gate SHALL count turns running at once across all projects. A thread holds a slot while its turn runs with no question open for the user, and from a granted start until it runs. Waiting starts SHALL be granted oldest task first, as the requirement "Waiting starts go to the oldest started task first" says. A start to a running thread SHALL pass without a slot. Starts the user makes SHALL pass at once and count. Holding a start SHALL NOT change the thread's status or queue.

#### Scenario: Who holds a slot and who gets the next one

- **WHEN** the limit is 2, thread A runs, thread B runs with a question open, thread C is idle, and agent starts are requested for D, then E, then D again
- **THEN** the first start for D is granted at once and holds a slot before D runs, the start for E is held with the reason "slot", and the second start for D waits without a reason and passes without a slot once D runs
- **AND** while E is held, a start for a message the user queued in C is granted at once
- **AND** after B's question closes while B's turn still runs, the ends of A's and D's turns leave E held, because B and C's granted start hold both slots before C runs
- **AND** after C runs and its turn ends, E is granted
- **AND** no thread's status or queued messages changed when a start was held or granted
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/turn-gate.spec.ts -g "the gate counts running turns without an open question and grants held starts in order"`
