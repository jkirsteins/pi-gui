## ADDED Requirements

### Requirement: Under high load, held starts still start while fewer turns than the floor run

While the load is high and fewer turns hold a slot than "Always allow at least" says, the gate SHALL start a start that the load holds, picked oldest task first. It SHALL go on until that many turns hold a slot. A start the floor lets through SHALL still need a free slot under the turn limit; while the limit is full it SHALL wait with the reason "slot".

#### Scenario: The floor starts the oldest task's held start first

- **WHEN** the load pause is on, the limit is 5, "Always allow at least" is 2, top-level thread A ran before threads X and Y started, X and Y run, the load is high, and starts are requested in this order: a scheduled-task run S, then a child R of A whose brief starts with "Role: reviewer"
- **THEN** S and R are held with the reason "load"
- **AND** after Y's turn ends, R is granted and S is still held with the reason "load"
- **AND** after R runs and X's turn ends, S is granted
- **AND** with the limit 1, "Always allow at least" 2, the load high and one thread running, a scheduled-task run waits with the reason "slot"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/turn-gate.spec.ts -g "under high load a held start still starts while fewer turns than the floor run"`

## MODIFIED Requirements

### Requirement: High load holds only low-priority starts

While the load is high, the gate SHALL hold low-priority starts: those a scheduled task makes, and those in a child thread whose brief's first line names the role "reviewer" or "babysitter", except those the load floor lets start. It SHALL NOT hold any other start, a start the user makes, a "Resume anyway", or a start requested while its thread is selected in a visible window. A start held before the user selected its thread SHALL stay held.

#### Scenario: High load holds scheduled runs, reviewers and babysitters only

- **WHEN** the load pause is on, the limit is 10, "Always allow at least" is 1, thread X runs, the load is high, and starts are requested in this order: a scheduled-task run S, a child R whose brief starts with "Role: reviewer", a child Y whose brief starts with "Role: babysitter", a lead L, an ordinary thread O, a reviewer child V while V is viewed, and a user start U
- **THEN** S, R and Y are held with the reason "load", and L, O, V and U are granted
- **AND** after R becomes the viewed thread, R is still held, and after "Resume anyway" for R, R is granted
- **AND** after the load turns normal, S and Y are granted in that order
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/turn-gate.spec.ts -g "high load holds scheduled runs, reviewers and babysitters only"`

### Requirement: A paused thread shows why and resumes on its own

A thread whose start the load holds SHALL show "Paused - high load" in its sidebar row (`data-sidebar-indicator="paused"`) and in its thread header, with "Resume anyway". When the load turns normal, held starts SHALL be granted oldest task first, and each held message SHALL arrive in its thread exactly once. A running turn SHALL never be interrupted.

#### Scenario: A busy machine pauses a scheduled run and a reviewer, then resumes them

- **WHEN** the load pause is on with the default marks, thread V is selected, the user's message in thread A gets a reply that the test holds open, the test feeds a reading of 2.5 per core at 0 seconds through the main-process test hook, and then a scheduled task fires its run into a new thread, the test runs `create_child_thread` for thread A twice, once with a brief whose first line is `Role: reviewer | Effort: high | Task: Check` and once with an ordinary brief, and the test runs `send_message_to_thread` from A to V
- **THEN** the scheduled run's thread and the reviewer child have `data-sidebar-indicator="paused"` and a status mark titled "Paused - high load", and the ordinary child and V get their replies
- **AND** with the reviewer child selected, its thread header shows "Paused - high load" and a "Resume anyway" button, and the child does not start
- **AND** after the test feeds readings of 1.0 per core at 100 and 160 seconds while A's reply is still held, both paused threads start, each shows its message exactly once and gets its reply, and no sidebar row has `data-sidebar-indicator="paused"`
- **AND** after A's reply is released, A's turn finishes with that reply: the pause did not interrupt it
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/turn-gate.spec.ts -g "a busy machine pauses a scheduled run and a reviewer, then resumes them"`
