## ADDED Requirements

### Requirement: The backlog sheet lists a project's tasks with the desktop's controls

When the core offers the backlog, a Backlog button on the thread list SHALL open the backlog sheet. The sheet SHALL draw the core's backlog view: a project picker, search, sort with "show done", grouping, a filter menu with every choice by group, a chip per active filter with "Clear all", group headers and task rows. Each control SHALL send its event to the core. The demo SHALL have the backlog of design.md, decision 9. Details are in design.md, decision 8.

#### Scenario: The backlog controls change the demo's list

- **WHEN** the app runs the demo and the user taps `backlog-open`
- **THEN** the sheet's title is "pi-gui", the headers `backlog-group-To Do` and `backlog-group-In Progress` show, and the rows `backlog-row-<id>` are, from top to bottom, TASK-15, TASK-40, TASK-40.1 and TASK-12
- **WHEN** the user opens `backlog-project`
- **THEN** it offers "pi-gui"
- **WHEN** the user picks "ID" in `backlog-sort` and "No grouping" in `backlog-group`
- **THEN** no `backlog-group-` header shows, and the rows are TASK-12, TASK-15, TASK-40 and TASK-40.1
- **WHEN** the user picks "Show done tasks" in `backlog-sort`
- **THEN** the rows are TASK-11, TASK-12, TASK-15, TASK-40 and TASK-40.1
- **WHEN** the user picks "Priority" in `backlog-group`
- **THEN** the headers `backlog-group-High`, `backlog-group-Medium`, `backlog-group-Low` and `backlog-group-No priority` show, and the rows are TASK-12, TASK-11, TASK-15, TASK-40 and TASK-40.1
- **WHEN** the user picks "Feature" in `backlog-filter`
- **THEN** the rows are TASK-12 and TASK-11, and the chip `backlog-chip-Type:feature` reads "Type: Feature"
- **WHEN** the user picks "Medium" in `backlog-filter`
- **THEN** the only row is TASK-11
- **WHEN** the user taps `backlog-chips-clear`
- **THEN** no `backlog-chip-` chip shows, and the rows are TASK-12, TASK-11, TASK-15, TASK-40 and TASK-40.1
- **WHEN** the user picks "Epic" in `backlog-filter`
- **THEN** the only row is TASK-40
- **WHEN** the user taps `backlog-chip-type-flag:epic`
- **THEN** no `backlog-chip-` chip shows, and the five rows show again
- **WHEN** the user picks "v1" in `backlog-filter`
- **THEN** the rows are TASK-12, TASK-11 and TASK-15
- **WHEN** the user picks "v1" again and then "ios" in `backlog-filter`
- **THEN** the rows are TASK-12 and TASK-11
- **WHEN** the user picks "ios" again and then "Blocked" in `backlog-filter`
- **THEN** the only row is TASK-15, and `backlog-row-TASK-15-blocked` shows
- **WHEN** the user picks "Blocked" again and types "docs" in the search field
- **THEN** the rows are TASK-40 and TASK-40.1
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testBacklogListControls`

### Requirement: A thread row's task ID opens the task's detail

When the core offers the backlog, a thread row's backlog task ID SHALL be its own button. A tap on it SHALL open the backlog sheet on that task's detail, and SHALL NOT open the thread. The detail SHALL show every property and section the core gives, and a link SHALL open the linked task. Details are in design.md, decisions 8 and 10.

#### Scenario: The task ID of a demo thread opens its detail with every section

- **WHEN** the app runs the demo and the user taps `thread-demo-1-task`
- **THEN** `backlog-detail-id` reads "TASK-12", `backlog-detail-title` "Add an offline banner", `backlog-detail-status` "In Progress", `backlog-detail-priority` "High", `backlog-detail-type` "Feature" and `backlog-detail-milestone` "v1"
- **AND** `backlog-label-ios`, `backlog-label-ui` and `backlog-link-TASK-11` show
- **AND** `backlog-section-description` holds the text "Show it at the top", `backlog-section-criteria` holds `backlog-criterion-0` with the value "checked" and `backlog-criterion-1` with the value "unchecked", `backlog-section-plan`, `backlog-section-notes` and `backlog-section-summary` show, `backlog-section-comments` holds the text "Looks good on iPad too.", and `backlog-section-references` holds the text "apps/ios/Pi/Views/BannerBar.swift"
- **AND** `composer-field` does not show
- **WHEN** the user taps `backlog-link-TASK-11`
- **THEN** `backlog-detail-id` reads "TASK-11", and `backlog-section-description` holds the text "A demo task."
- **WHEN** the user goes back
- **THEN** the row `backlog-row-TASK-12` shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testThreadTaskOpensItsDetail`

### Requirement: The composer's model and thinking menus are 44-point tap targets

The composer's model and thinking menus SHALL each be at least 44 by 44 points, so that `testControlsAreBigEnoughToTap` passes on every screen it walks with no exception. The drawn chip SHALL keep its size; only the tapped frame grows. Details are in design.md, decision 11.

#### Scenario: Every composer button is big enough to tap, including the model and thinking menus

- **WHEN** the UI test walks pairing, the thread list, the thread "Approve the dark mode design" with its card row, and the running thread "Add an offline banner"
- **THEN** every control the requirement "Screens do not overlap, clip or have small controls" names is at least 44 points wide and 44 points high
- **AND** that includes `composer-model` and `composer-thinking` on both thread screens
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/LayoutTests/testControlsAreBigEnoughToTap`
