## Why

The Backlog view lists 167 tasks in this repository. The only way to narrow the list is the search box. The user cannot list all epics, and cannot see how far an epic is. An epic in Backlog.md is a task that other tasks name as their parent (`parentTaskId`). The view loads `type` and `parentTaskId` today but shows neither in the list, and the detail panel shows no parent or subtasks.

## What Changes

- A "Filter" menu next to the search box. Groups: Type (with "Epic" first), Priority, Label, Milestone and Readiness (Ready, Blocked). Choices inside a group combine with OR. Groups combine with AND. Filters combine with the search and with "Show done tasks", and apply to the list and the board.
- Active filters show as removable chips with "Clear all". Filters are saved with the other Backlog view choices and survive a restart.
- Each list row shows the task type.
- An epic row shows its subtask progress (done subtasks / all subtasks). A subtask row shows its epic's ID.
- The detail panel shows "Parent" and "Subtasks". Each ID opens that task, like "Depends on" does today.
- Two new groupings: "Type" and "Epic".

No change to Backlog.md files, to the CLI call or to main-process parsing. All work is in the renderer.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `backlog-viewer`: adds filtering, the type badge and epic structure, and the Type and Epic groupings.

## Impact

- `apps/desktop/src/features/backlog/backlog-view-model.ts`: filter, option, progress and grouping logic.
- `apps/desktop/src/features/backlog/backlog-prefs.ts`: saved filters.
- `apps/desktop/src/features/backlog/backlog-view.tsx`: filter menu, chips, row badges.
- `apps/desktop/src/features/backlog/backlog-detail.tsx`: Parent and Subtasks.
- `apps/desktop/src/styles/backlog.css`: styles for the new elements.
- Tests: `apps/desktop/tests/unit/backlog-view-model.spec.ts`, new `apps/desktop/tests/unit/backlog-prefs.spec.ts`, `apps/desktop/tests/core/backlog-viewer.spec.ts`, and an optional patch argument on `addFixtureTask` in `apps/desktop/tests/helpers/backlog-fixtures.ts`.
