# turn-changes Specification

## Purpose

TBD - created by archiving change turn-changes-no-main-block. Update Purpose after archive.

## Requirements

### Requirement: Reading turn changes does not block the main event loop

The app SHALL answer a request for a thread's turn changes without blocking the main event loop for more than a few milliseconds. The time does not grow with the number of stored child threads or with other app state. The turn changes card and the task summary SHALL show the same files, line counts and diffs as before.

#### Scenario: A 50-file turn blocks main for less than 20 ms

- **WHEN** the app starts with the lag probe on and with 500 stored child threads that hold 80 evidence records each
- **AND** the user starts a thread whose first turn writes 50 files
- **AND** the turn changes card shows "Edited 50 files"
- **THEN** the main summaries of the lag probe recording contain at least one `ipc:pi-gui:get-turn-changes` call
- **AND** the total time of all `ipc:pi-gui:get-turn-changes` calls in those summaries is less than 20 ms
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/turn-changes-main-block.spec.ts -g "a 50-file turn blocks main for less than 20 ms"`

#### Scenario: The changes card and the task summary show the same data as before

- **WHEN** the existing core tests of the turn changes card, the turn review and the task summary run
- **THEN** all of them pass without changes to their expectations
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/turn-changes-card.spec.ts apps/desktop/tests/core/review-turns.spec.ts apps/desktop/tests/core/task-summary.spec.ts`

### Requirement: Turn summaries start a bounded number of git processes

The app SHALL run at most 4 `git` processes at a time to summarize the turns of a thread. Turns that are not summarized yet SHALL wait for a free slot. Every turn SHALL still get its summary.

#### Scenario: 50 uncached turns run at most 4 git processes at a time

- **WHEN** the turn changes of a thread with 50 turns are read for the first time, and none of the 50 turns has a cached summary
- **THEN** the answer holds a summary for each of the 50 turns
- **AND** at no time do more than 4 of the `git` processes started for these summaries run at once
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/review-owner.spec.ts -g "50 uncached turns run at most 4 git processes at a time"`
