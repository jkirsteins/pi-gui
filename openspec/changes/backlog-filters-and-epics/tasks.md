# Tasks

## 1. Filter logic and saved filters

- [x] 1.1 In `apps/desktop/tests/unit/backlog-view-model.spec.ts`, write the tests "filters combine with or inside a group and and across groups" and "filter choices come from the loaded tasks and stale choices are ignored", exactly as in the scenarios of the same names. Run them and see them fail
- [x] 1.2 In `apps/desktop/src/features/backlog/backlog-view-model.ts`, add `BacklogReadiness`, `BacklogFilters`, `NO_FILTERS`, `isEpic`, `applyFilters`, `filterOptions` and `activeFilters` (design.md decision 1). Run the two tests and the rest of the file, and see them pass
- [x] 1.3 Create `apps/desktop/tests/unit/backlog-prefs.spec.ts` with the test "saved filters load safely", exactly as in its scenario. Before each step, set `globalThis.window` to an object whose `localStorage` is a small in-memory `getItem`/`setItem` store, and remove it after the test. Run it and see it fail
- [x] 1.4 In `apps/desktop/src/features/backlog/backlog-prefs.ts`, add `filters` to `BacklogPrefs` and `DEFAULT_BACKLOG_PREFS`, and parse it in `loadBacklogPrefs` (design.md decision 4). Run the test from 1.3 and see it pass. Commit with the change folder `openspec/changes/backlog-filters-and-epics/` and push

## 2. Filter menu and chips

- [x] 2.1 In `apps/desktop/tests/helpers/backlog-fixtures.ts`, give `addFixtureTask` the optional fourth parameter `patch` (design.md decision 8). In `apps/desktop/tests/core/backlog-viewer.spec.ts`, add the helper `withEpicApp` (decision 8) and write the tests "the filter menu narrows the list and chips clear it" and "filters survive a restart", exactly as in their scenarios. Model the restart test on "layout and sort choices survive a restart". Run them and see them fail
- [x] 2.2 In `apps/desktop/src/features/backlog/backlog-view.tsx`, wire the filter pipeline and `reveal` (decision 2), and add the Filter menu and the chips (decision 3). Add their styles to `apps/desktop/src/styles/backlog.css` using only existing theme variables. Run the two tests from 2.1, the whole `test:core:backlog-viewer` lane and the unit test "backlog styles use only defined theme variables", and see them pass. Commit and push

## 3. Epic structure on rows and in the detail panel

- [x] 3.1 In `backlog-view-model.spec.ts`, write the test "epic progress counts done subtasks". In `backlog-viewer.spec.ts`, write the tests "a row shows type epic progress and parent" and "parent and subtask links open those tasks", using `withEpicApp`. Use `exact: true` for the "TASK-1" button name. Run them and see them fail
- [x] 3.2 Add `subtaskProgress` to `backlog-view-model.ts`, and the type, parent and progress elements to `TaskRow` (decision 5). Add `TaskLinks`, "Parent" and "Subtasks" to `apps/desktop/src/features/backlog/backlog-detail.tsx` (decision 6). Add styles to `backlog.css`. Run the three tests from 3.1 and the test "clicking a dependency opens that task", and see them pass. Commit and push

## 4. Type and Epic groupings

- [x] 4.1 In `backlog-view-model.spec.ts`, write the test "groups by type and by epic". In `backlog-viewer.spec.ts`, write the test "grouping by epic in the app", using `withEpicApp`. Run them and see them fail
- [x] 4.2 Add `"type"` and `"epic"` to `BacklogGrouping` and `BACKLOG_GROUPINGS`, and the `allTasks` parameter and both groupings to `groupTasks` (decision 7). Pass `tasks` as `allTasks` from `backlog-view.tsx`. Run the two tests from 4.1 and the test "groups by priority milestone and none", and see them pass. Commit and push

## 5. Checks

- [x] 5.1 Run `openspec validate backlog-filters-and-epics --strict` and `pnpm check`, and see both pass
- [x] 5.2 Run every scenario's Verified by command from `openspec/changes/backlog-filters-and-epics/specs/backlog-viewer/spec.md`, and the whole `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer` lane, and see each pass. Commit and push
