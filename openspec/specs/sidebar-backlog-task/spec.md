# sidebar-backlog-task Specification

## Purpose

Defines how the sidebar shows the backlog task ID carried in a thread's title as a subtitle under the title, so the ID is always visible without taking width from the title.

## Requirements

### Requirement: Backlog task IDs are read from thread titles

The sidebar SHALL recognise a backlog task ID in a thread title when, after an optional `[Stage] ` tag and an optional `<Label>: ` prefix, the title continues with an upper-case ID of the form `<PREFIX>-<number>` (optionally followed by `.<number>` parts) and then `: `. The displayed title SHALL be the raw title without the stage tag and without the `<ID>: ` part. An ID-like text anywhere else in the title SHALL NOT be recognised.

#### Scenario: Lead, worker and plain titles are split correctly

- **WHEN** the title parser is given "[Build] TASK-77: Fix pnpm check on jk", "Implementer: TASK-87.1: Fix x", "TASK-5: Plain", "Fix TASK-77 later", "[Build] check-specs command" and "Implementer: Fix x"
- **THEN** it returns, in order: stage Build, ID "TASK-77", title "Fix pnpm check on jk"; no stage, ID "TASK-87.1", title "Implementer: Fix x"; no stage, ID "TASK-5", title "Plain"; no stage, no ID, title "Fix TASK-77 later"; stage Build, no ID, title "check-specs command"; no stage, no ID, title "Implementer: Fix x"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/stage-title.spec.ts --grep "backlog task ids are split out of lead, worker and plain titles"`

### Requirement: The backlog task ID is shown as a subtitle

A sidebar row whose title carries a backlog task ID SHALL show the ID as a separate line directly under the title, SHALL NOT show the ID on the title line, and SHALL give the full raw title as the title's tooltip. A row whose title carries no ID SHALL have no subtitle line.

#### Scenario: Lead row shows the ID under its title

- **WHEN** threads titled "[Build] TASK-77: Fix pnpm check on jk" and "Plain sibling thread" are shown in the sidebar
- **THEN** the first row's title element reads exactly "Fix pnpm check on jk", its tooltip (`title` attribute) is "[Build] TASK-77: Fix pnpm check on jk", it has a subtitle element reading exactly "TASK-77" whose top edge is at or below the title element's bottom edge, and its stage badge still reads "Build"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-backlog-task --grep "backlog task id is shown under the title"`

#### Scenario: Row without an ID has no subtitle

- **WHEN** threads titled "[Build] TASK-77: Fix pnpm check on jk" and "Plain sibling thread" are shown in the sidebar
- **THEN** the "Plain sibling thread" row contains no backlog task subtitle element, and its height is less than the height of the row with the ID
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-backlog-task --grep "a row without a backlog task id has no subtitle"`

#### Scenario: Subtitle styling uses only defined theme variables

- **WHEN** the unit test reads every `var(--name)` used inside `.session-row__backlog-task` rules in `apps/desktop/src/styles/sidebar.css`
- **THEN** there is at least one such rule, each name is either a key returned by the theme engine for every preset and variant, or a custom property declared in a stylesheet under `apps/desktop/src/styles/`, and the test fails naming any variable that is neither
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/sidebar-stage-badge.spec.ts --grep "backlog task subtitle uses only defined theme variables"`

### Requirement: The task ID under a thread title opens the task

When the thread's repository has a backlog, the task ID shown under a sidebar thread's title SHALL be a keyboard-focusable button labelled "Open <ID> in Backlog". Clicking it SHALL open the Backlog view on the thread's repository with that task selected, without selecting the thread. Clicking anywhere else on the row SHALL still open the thread.

#### Scenario: Clicking the ID opens the task

- **WHEN** the sidebar shows the thread "[Build] TASK-2: Sidebar polish" in alpha, which has a backlog, and the user clicks "TASK-2" under its title
- **THEN** the Backlog view shows alpha with TASK-2 selected in the list and in the detail panel, and the button had the accessible name "Open TASK-2 in Backlog"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "sidebar task id opens the task in backlog"`

#### Scenario: Clicking the title still opens the thread

- **WHEN** the user clicks the title text "Sidebar polish" of that row
- **THEN** the thread "[Build] TASK-2: Sidebar polish" is selected and its conversation is shown, not the Backlog view
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "clicking the title of a linked row still opens the thread"`
