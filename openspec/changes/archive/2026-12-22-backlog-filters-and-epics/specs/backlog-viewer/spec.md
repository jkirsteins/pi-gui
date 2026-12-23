## ADDED Requirements

### Requirement: Tasks can be filtered by type, priority, label, milestone and readiness

A "Filter" menu next to the search field SHALL offer the groups Type, Priority, Label, Milestone and Readiness. Type SHALL offer "Epic" (a task with a subtask in the list) first. Readiness SHALL offer "Ready" and "Blocked". Other choices SHALL be the values present in the loaded tasks. Choices in one group SHALL combine with OR, groups with AND, and filters with the search and "Show done tasks", in the list and the board.

#### Scenario: Filters combine with OR inside a group and AND across groups

- **WHEN** `applyFilters` runs on four tasks: TASK-1 (type feature, priority medium, `isReady` true) is the parent of TASK-2 (type bug, priority high, label ui, milestone m-1, depends on TASK-1, `isReady` false); TASK-3 (type bug, priority low, label docs, Done, `isReady` false); TASK-4 (no type, `isReady` false); every call passes all four as `tasks` and `allTasks`, except one Epic call that passes only TASK-1, TASK-3 and TASK-4 as `tasks`
- **THEN** no filters return all four; Epic returns [TASK-1], also in the call without TASK-2; Epic plus type bug returns [TASK-1, TASK-2, TASK-3]; type bug plus priority high returns [TASK-2]; priorities high and low return [TASK-2, TASK-3]; labels ui and docs return [TASK-2, TASK-3]; milestone m-1 returns [TASK-2]; Ready returns [TASK-1]; Blocked returns [TASK-2]; Ready plus Blocked returns [TASK-1, TASK-2]
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-view-model.spec.ts --grep "filters combine with or inside a group and and across groups"`

#### Scenario: Filter choices come from the loaded tasks and stale choices are ignored

- **WHEN** the view model lists the filter choices of tasks with the types feature, bug and none, the priorities low, high and medium, the labels ui, docs and ui again, and the milestones m-2 and m-1; then saved filters with type spike, label ui, label gone, milestone m-9, Epic and Blocked are checked against those choices
- **THEN** the choices are types [bug, feature], priorities [high, medium, low], labels [docs, ui] and milestones [m-1, m-2]; the active filters keep label ui, Epic and Blocked, and drop type spike, label gone and milestone m-9
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-view-model.spec.ts --grep "filter choices come from the loaded tasks and stale choices are ignored"`

#### Scenario: The filter menu narrows the list and chips clear it

- **WHEN** alpha has the extra subtasks TASK-1.1 (parent TASK-1, type bug, To Do) and TASK-1.2 (parent TASK-1, Done), and in the Backlog view the user opens "Filter" and checks "Epic", then "Feature" under Type, then "High" under Priority; then clicks the chip "Priority: High"; then types "changelog" in the search and clears it; then switches to the board; then clicks "Clear all"; then switches back to the list and checks "Low" under Priority; then switches on "Show done tasks"
- **THEN** the Type group offers "Epic", "Bug" and "Feature" in this order; after Epic the list shows only TASK-1; after Feature it shows TASK-1 and TASK-3; after High it shows only TASK-3 and the chips read "Type: Epic", "Type: Feature" and "Priority: High"; after the chip click the list shows TASK-1 and TASK-3; the search shows "No tasks match"; the board shows only the TASK-1 and TASK-3 cards; after "Clear all" no chip is shown and the board shows 4 cards in "To Do" and 2 in "In Progress"; with "Low" the list shows only TASK-5, and the Done task TASK-7 (priority low) has no row; after "Show done tasks" the list shows TASK-5 and TASK-7
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "the filter menu narrows the list and chips clear it"`

### Requirement: Active filters show as chips and are saved

Each active choice SHALL show as a removable chip, with a "Clear all" button. Filters SHALL be saved with the other Backlog view choices. A saved choice that the shown repository does not offer SHALL be ignored and SHALL NOT show a chip. Malformed saved values SHALL be dropped on load.

#### Scenario: Saved filters load safely

- **WHEN** `loadBacklogPrefs` reads stored prefs with no `filters` field; then stored filters with `epics: "yes"`, `types: [1, "bug"]`, `labels: "ui"` and `readiness: ["ready", "soon"]`; then the filters that `saveBacklogPrefs` wrote with Epic, type feature and Blocked
- **THEN** the first load has no filters; the second has Epic off, types [bug], no labels and readiness [ready]; the third returns Epic, type feature and Blocked unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-prefs.spec.ts --grep "saved filters load safely"`

#### Scenario: Filters survive a restart

- **WHEN** the user checks "Feature" under Type and "Blocked" under Readiness in alpha, quits the app, starts it again with the same profile and opens the Backlog view
- **THEN** before the restart the list showed only TASK-3; after it, the chips read "Type: Feature" and "Readiness: Blocked" and the list shows only TASK-3
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "filters survive a restart"`

### Requirement: Rows show the task type and the epic structure

Each list row SHALL show the task's type when it has one. An epic row SHALL show its subtask progress as `<done>/<all> subtasks`, counted over the loaded tasks, so done subtasks count while "Show done tasks" is off and archived tasks do not count. A subtask row SHALL show its parent's ID.

#### Scenario: Epic progress counts done subtasks

- **WHEN** the view model computes subtask progress for TASK-1, whose subtasks in the list are TASK-1.1 (To Do), TASK-1.2 (Done) and task-1.3 (In Progress, parent written as "task-1"), and for TASK-2, which has no subtasks
- **THEN** TASK-1 has 1 done of 3, and TASK-2 has no progress
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-view-model.spec.ts --grep "epic progress counts done subtasks"`

#### Scenario: A row shows type, epic progress and parent

- **WHEN** alpha has the extra subtasks TASK-1.1 (parent TASK-1, type bug, To Do) and TASK-1.2 (parent TASK-1, Done), and the Backlog view shows alpha with "Show done tasks" off
- **THEN** the TASK-1 row shows "1/2 subtasks"; the TASK-1.1 row shows the type "Bug" and the parent "TASK-1"; the TASK-3 row shows the type "Feature"; the TASK-2 row has no type, no progress and no parent element
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "a row shows type epic progress and parent"`

### Requirement: The detail panel links a task to its parent and subtasks

The detail panel SHALL show "Parent" when the task has a parent, and "Subtasks" with the subtask IDs in ID order when it has subtasks. Each ID SHALL open that task. Opening a task SHALL first undo whatever hides its row: a search, the active filters, or hidden done tasks.

#### Scenario: Parent and subtask links open those tasks

- **WHEN** alpha has the extra subtasks TASK-1.1 (parent TASK-1, type bug) and TASK-1.2 (parent TASK-1, Done); the user selects TASK-1 and clicks "TASK-1.2" under "Subtasks"; then clicks "TASK-1" under "Parent"; then checks "Epic" in the Filter menu, selects TASK-1 and clicks "TASK-1.1" under "Subtasks"
- **THEN** the TASK-1 panel has no "Parent" and its "Subtasks" read "TASK-1.1" and "TASK-1.2"; the first click shows TASK-1.2 in the panel and its row is visible and selected; the second shows TASK-1; after the Epic filter the TASK-1.1 row was hidden, and the last click shows TASK-1.1 in the panel, its row is visible and selected, and no filter chip is shown
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "parent and subtask links open those tasks"`

## MODIFIED Requirements

### Requirement: Tasks can be sorted and grouped

The sort menu SHALL offer Manual order, Priority (high, medium, low, none), Recently updated (update time, else creation time, newest first), Newest (creation time, newest first) and ID (number ascending); ties SHALL fall back to manual order. It SHALL offer grouping by Status, Priority, Milestone, Type, Epic or none. Epic grouping SHALL put each subtask in its parent's group, an epic without a parent first in its own group, and other tasks in "No epic".

#### Scenario: Each sort option orders tasks

- **WHEN** the view model sorts a fixed set of tasks by each sort option
- **THEN** each result matches the expected order written in the test, including manual-order tie-breaks
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-view-model.spec.ts --grep "sorts by every sort option"`

#### Scenario: Each grouping option groups tasks

- **WHEN** the view model groups a fixed set of tasks by Priority, by Milestone and by none
- **THEN** priority groups come as High, Medium, Low, No priority; milestone groups come in first-seen order with "No milestone" last; and "none" yields one group with every task
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-view-model.spec.ts --grep "groups by priority milestone and none"`

#### Scenario: Grouping by type and by epic

- **WHEN** the view model groups by Type and by Epic a list where TASK-10 (type feature) is the parent of TASK-11 (type bug) and TASK-12 (no type); TASK-12 is the parent of TASK-13; TASK-2 (type bug) is the parent of TASK-3; TASK-5 has the parent TASK-99, which is not in the list; and TASK-7 has no parent and no subtasks; no task has an ordinal; the grouped list leaves TASK-3 out while the full list passed as `allTasks` has it
- **THEN** Type groups are "Bug" [TASK-2, TASK-11], "Feature" [TASK-10], then "No type" [TASK-5, TASK-7, TASK-12, TASK-13]; Epic groups are "TASK-2: <title>" [TASK-2], "TASK-10: <title>" [TASK-10, TASK-11, TASK-12], "TASK-12: <title>" [TASK-13], "TASK-99" [TASK-5], then "No epic" [TASK-7]
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-view-model.spec.ts --grep "groups by type and by epic"`

#### Scenario: Grouping by epic in the app

- **WHEN** alpha has the extra subtasks TASK-1.1 (parent TASK-1) and TASK-1.2 (parent TASK-1, Done), and the user opens the sort menu and chooses "Epic" under "Group by"
- **THEN** the "Group by" items read Status, Priority, Milestone, Type, Epic and No grouping; the group headers read "TASK-1: Write the onboarding copy" and "No epic"; the first group's rows are TASK-1 and TASK-1.1; "No epic" has the count 4
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "grouping by epic in the app"`

#### Scenario: Sorting by priority in the app

- **WHEN** the user chooses "Priority" in the sort menu of the Backlog view showing "alpha"
- **THEN** the sort button reads "Priority" and within the To Do group the rows come in high, medium, low order as in the fixture
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "choosing sort by priority reorders the list"`
