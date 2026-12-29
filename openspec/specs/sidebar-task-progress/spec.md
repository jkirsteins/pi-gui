# sidebar-task-progress Specification

## Purpose

TBD - created by archiving change task-progress-rollup. Update Purpose after archive.

## Requirements

### Requirement: A lead thread's sidebar row shows its task's short progress

Every 60 seconds and at start, the main process SHALL compute progress with `readProgressFacts` for each lead: a thread whose title has a stage tag other than Done, Merged or Closed, and each running workflow subtask's lead. It SHALL run no check. A task in discuss or done, or without task state, SHALL have no progress. A lead's row SHALL show the short form without the stage on one line with an ellipsis, on grid row 5, upright, with the full line as tooltip and accessible description.

#### Scenario: A lead row shows its short progress, and other rows do not

- **WHEN** a git project has task state at stage build entered 2 hours 5 minutes ago, a change with 2 scenarios, a ledger run of the first scenario's check passing on the current code, and a last commit 40 minutes old
- **AND** the project has the threads "[Build] TASK-9: Roll up", "Implementer: TASK-9: Roll up" and "Plain thread", and a second git project with task state at stage done has the thread "[Review] TASK-8: Old"
- **AND** the progress tick runs
- **THEN** the "[Build] TASK-9: Roll up" row has one `task-progress` element whose text matches `^2h 0\dm - 1/2 pass - commit 4\dm ago - quiet \d+m$` and does not contain "Build"
- **AND** its `title` starts with `Stage: Build 2h 0` and contains `| Gate tries `, and the row's `.session-row__select` button has that title as its accessible description
- **AND** at the default sidebar width the text element's `scrollWidth` is greater than its `clientWidth`, its `text-overflow` is "ellipsis", and its height is less than twice its font size
- **AND** the `task-progress` element's computed `grid-row-start` is "5" and its `font-style` is "normal", and it has no `task-progress-loop` element
- **AND** the "Implementer", "Plain thread" and "[Review] TASK-8: Old" rows have no `task-progress` element
- **AND** after a new commit in the first project and another tick, the text contains `commit 0m ago`
- **AND** after its task state moves to stage discuss and another tick, the row has no `task-progress` element
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-task-progress.spec.ts -g "a lead row shows its short progress, and other rows do not"`

### Requirement: A lead row is marked while its loop signal is on

While a lead's task has a check that failed on 3 or more code versions with no pass since, its sidebar row SHALL show a warning mark in the theme's warning color before the progress text. The mark's tooltip and accessible name SHALL be the loop text, which names the check. Without the loop signal the row SHALL show no mark. The mark SHALL change nothing else: no message, no stop, no change of the run.

#### Scenario: The loop mark shows while a check keeps failing and goes after a pass

- **WHEN** the lead project of "A lead row shows its short progress, and other rows do not" has a ledger where the second scenario's check failed on 3 different trees with no pass since, and the progress tick runs
- **THEN** the "[Build] TASK-9: Roll up" row has one `task-progress-loop` element, its computed `color` equals the theme's `--warning` value, and its `title` and accessible name are exactly `Failed on 3 code versions, no pass since: <second scenario name>`
- **AND** the row's `task-progress` text does not contain "Failed"
- **AND** after a passing run of that check is recorded on a fourth tree and the tick runs again, the row has no `task-progress-loop` element and still has its `task-progress` element
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-task-progress.spec.ts -g "the loop mark shows while a check keeps failing and goes after a pass"`
