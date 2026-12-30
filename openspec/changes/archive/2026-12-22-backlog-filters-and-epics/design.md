## Context

- `apps/desktop/src/features/backlog/backlog-view.tsx` renders the toolbar (search, the "Sort and group" menu with "Show done tasks", the list/board toggle), the list rows (`TaskRow`), the board cards (`TaskCard`) and the detail panel. Today the view computes `searched = hideDone(filterTasks(tasks, query), statuses, prefs.showDone)` and builds groups from it.
- `apps/desktop/src/features/backlog/backlog-view-model.ts` holds the pure logic: `filterTasks`, `sortTasks`, `groupTasks`, `boardColumns`, `hideDone`, `isBlocked`, `doneStatus`.
- `apps/desktop/src/features/backlog/backlog-prefs.ts` saves `layout`, `sort`, `grouping` and `showDone` in localStorage under `pi-gui.backlog.prefs`. `loadBacklogPrefs` checks every field and falls back to the default.
- `BacklogTaskSummary` (`apps/desktop/contracts/backlog.ts`) already has `type?`, `parentTaskId?`, `isReady`, `labels`, `milestone?` and `priority?`. `electron/platform/backlog/backlog-cli.ts` already fills them. No main-process change is needed.
- `reveal(taskId)` in `backlog-view.tsx` selects a task opened from outside its row. It first clears a search that hides the task and switches on "Show done tasks" when the task is done.
- The Electron tests use a fake `backlog` CLI that serves JSON captured from Backlog.md 1.57.4 (`apps/desktop/tests/fixtures/backlog-viewer/`). The alpha fixture has TASK-1 to TASK-7. Only TASK-3 has a type (`feature`). No task has a parent. `addFixtureTask(repoPath, id, title)` appends a task copied from TASK-1 to the fixture list.

## Spikes

1. Real Backlog.md 1.57.4 in a scratch repository (`/tmp/spike-bl-Gl6Q`): created TASK-1 (type feature), then subtasks TASK-1.1 (type bug), TASK-1.2 (status Done) and TASK-1.3 with `-p TASK-1`, then archived TASK-1.3. `backlog task list --json` printed TASK-1 (parentTaskId null), TASK-1.1 (parentTaskId "TASK-1"), TASK-1.2 (Done, parentTaskId "TASK-1"). Result: the list includes done tasks, subtasks carry `parentTaskId` in the same ID form, and archived tasks are not listed. So progress can come from the loaded list, and archived subtasks are not counted.
2. `backlog task list --json` in this repository's primary checkout: 167 tasks. Types: feature 46, enhancement 42, bug 39, chore 16, task 11, spike 5, docs 4, none 4. Parents: TASK-281 (42), TASK-360 (17), TASK-305 (16), TASK-244 (4), TASK-346 (1), TASK-364 (1). Every parent ID is in the list. One milestone (`m-1`, 8 tasks). Result: "Epic" is not a type value, and some tasks have no type.
3. `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-view-model.spec.ts` passed (8 tests) after `pnpm install`. `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "clicking a dependency opens that task"` passed. Both command forms work in this worktree.

## Goals / Non-Goals

Goals: filter by type (including Epic), priority, label, milestone and readiness; show type on rows; show epic progress, the parent epic and the subtasks; group by Type and by Epic.

Non-goals: see "Left out" below.

## Decisions

### 1. Filter model

In `backlog-view-model.ts`:

```ts
export type BacklogReadiness = "ready" | "blocked";
export interface BacklogFilters {
  readonly epics: boolean;
  readonly types: readonly string[];
  readonly priorities: readonly string[];
  readonly labels: readonly string[];
  readonly milestones: readonly string[];
  readonly readiness: readonly BacklogReadiness[];
}
export const NO_FILTERS: BacklogFilters; // false and empty lists
```

"Epic" is a flag, not a type string, so a future real type named "epic" cannot clash with it. The Type group matches a task when (`epics` and the task is an epic) or `types` includes `task.type`.

- `isEpic(task, allTasks)`: true when a task in `allTasks` has `parentTaskId` equal to `task.id`, ignoring case.
- `applyFilters(tasks, filters, allTasks, statuses)`: returns the tasks that pass every group that has a choice. An empty group passes every task. Priority matches `task.priority`. Label matches when the task has any chosen label. Milestone matches `task.milestone`. Readiness "ready" matches `task.isReady`. "blocked" matches `isBlocked(task, allTasks, statuses)`. `allTasks` is the full loaded list, so an epic stays an epic when its subtasks are hidden.
- `filterOptions(tasks)`: the choices the menu offers, from the loaded tasks: `types` (distinct, alphabetical), `priorities` (distinct; high, medium, low first, then others alphabetical), `labels` (distinct, alphabetical), `milestones` (distinct, alphabetical). Epic and the two readiness choices are always offered.
- `activeFilters(filters, options)`: drops every saved choice that `options` does not offer. `epics` and `readiness` stay as saved. Prefs are shared by all repositories, so a label chosen in one repository must not empty the list of another.

### 2. Filter pipeline in the view

```ts
const options = useMemo(() => filterOptions(tasks), [tasks]);
const active = useMemo(() => activeFilters(prefs.filters, options), [prefs.filters, options]);
const searched = hideDone(
  applyFilters(filterTasks(tasks, query), active, tasks, statuses),
  statuses,
  prefs.showDone,
);
```

The list, the board and the "No tasks match" message keep using `searched`. Toggling a choice writes `updatePrefs({ filters: toggled })`, where `toggled` starts from `active`, not from `prefs.filters`. So stale choices are dropped once the user edits filters.

`reveal` gets one more step: when `applyFilters([found], active, tasks, statuses)` is empty, it calls `updatePrefs({ filters: NO_FILTERS })`. This matches how it clears the search today.

### 3. Filter menu and chips

- A button with `data-testid="backlog-filter"` and text "Filter", placed between the search field and the sort button. It opens a popover with `role="menu"` and `aria-label="Filter"`, built like the sort menu (`useDismiss`, Escape closes).
- Groups in this order, each a `MenuLabel` and a `div role="group"` with `aria-label` equal to the group name: "Type" (Epic, then each type title-cased), "Priority" (title-cased), "Label", "Milestone", "Readiness" (Ready, Blocked). A group with no choices is not rendered.
- Each choice is a `menuitemcheckbox` with `aria-checked`. Clicking it toggles the choice and keeps the menu open.
- When any active choice exists, a row `data-testid="backlog-filter-chips"` appears under the toolbar. Each choice is a button `.backlog-filter-chip` with the text `<Group>: <Choice>` (for example "Type: Epic", "Priority: High", "Label: ui", "Readiness: Blocked") and `aria-label="Remove filter <Group>: <Choice>"`. Clicking it removes that choice. A last button "Clear all" sets `NO_FILTERS`.

### 4. Saved filters

`BacklogPrefs` gets `filters: BacklogFilters`, default `NO_FILTERS`. `loadBacklogPrefs` reads `raw.filters`: when it is not an object, use `NO_FILTERS`. `epics` is `raw.filters.epics === true`. Each list keeps only its string entries. `readiness` keeps only "ready" and "blocked". `saveBacklogPrefs` does not change.

### 5. Row badges and epic progress

- `subtaskProgress(task, allTasks, statuses)`: `{ done, total }` over tasks in `allTasks` whose `parentTaskId` equals `task.id` (ignoring case), where done means `status === doneStatus(statuses)`. Returns `undefined` when `total` is 0. It uses the full list, so done subtasks count while "Show done tasks" is off. Archived tasks are not in the list (spike 1) and are not counted.
- `TaskRow` gets, in `backlog-row__meta` before the labels: `<span class="backlog-row__type">` with the title-cased type when the task has one; `<span class="backlog-row__parent">` with `task.parentTaskId` when set; `<span class="backlog-row__subtasks" title="Subtasks done">` with the text `<done>/<total> subtasks` when `subtaskProgress` is defined. `TaskMeta` carries the progress so `metaFor` computes it once per row.
- Board cards do not change.

### 6. Parent and Subtasks in the detail panel

In `backlog-detail.tsx`, extract the "Depends on" button list into a local `TaskLinks({ ids, tasks, done, onSelectTask })` component and use it three times. After "Depends on":

- "Parent": shown only when `summary.parentTaskId` is set. One link.
- "Subtasks": shown only when the task has subtasks. The IDs of tasks whose `parentTaskId` equals `summary.id` (ignoring case), in ID order (`sortTasks(..., "id")`).

A link to a task missing from the list is disabled, as for dependencies. Clicking a link calls `onSelectTask`, which is `reveal`, so it clears a hiding search or filter and shows done tasks when needed.

### 7. Type and Epic groupings

`BacklogGrouping` gets `"type"` and `"epic"`. `BACKLOG_GROUPINGS` becomes Status, Priority, Milestone, Type, Epic, No grouping. `groupTasks` gets a fifth parameter `allTasks: readonly BacklogTaskSummary[] = tasks`. The view passes the full loaded list.

- Type: one group per type, labelled title-cased, in alphabetical order, then "No type" last.
- Epic: a task with a `parentTaskId` goes to its parent's group. A task without a parent that `isEpic(task, allTasks)` goes to its own group, as the first row. Every other task goes to "No epic". Epic groups come in ID order of the epic ID. A group's label is `<ID>: <title>` when the epic is in `allTasks`, else the ID. Inside a group, the epic row comes first, then the subtasks in the chosen sort. "No epic" is last. A nested subtask (a subtask that is also an epic) sits in its own parent's group.

The board ignores grouping, as today.

### 8. Test fixture

`addFixtureTask(repoPath, id, title, patch: Record<string, unknown> = {})` spreads `patch` last into the summary, so a test can set `parentTaskId`, `type` and `status`. In `backlog-viewer.spec.ts`, a helper `withEpicApp(run)` creates the fixture, calls `addFixtureTask(fixture.alpha, "TASK-1.1", "Draft the welcome screen", { parentTaskId: "TASK-1", type: "bug" })` and `addFixtureTask(fixture.alpha, "TASK-1.2", "Pick the tone", { parentTaskId: "TASK-1", status: "Done" })`, then launches. The alpha fixture files do not change, so existing tests keep their counts.

## Left out

- Board cards get no type badge, parent or progress. The user asked for rows; filters still apply to the board.
- "No type", "No priority" and "No milestone" filter choices. Not asked for.
- Saved views, a nested collapsible tree, stale-task highlighting, bulk edit, a new "epic" type value, multi-repository views. Out of scope by the user's choice.
- Filters per repository. Prefs are global today; stale choices are ignored instead (decision 1).
- A count on the Filter button. The chips already show what is active.

## Risks / Trade-offs

- A saved choice that the current repository does not offer is ignored and not shown as a chip. Switching back to a repository that offers it applies it again. This is intended: nothing hides tasks without a visible chip.
- `isEpic` and `subtaskProgress` scan the list per row. With 167 tasks this is about 28,000 comparisons per render, which is small. If it shows up in profiling, build a parent-to-children map once per list.

## Size

The change has 13 scenarios. 3 of them ("Each sort option orders tasks", "Each grouping option groups tasks", "Sorting by priority in the app") are existing scenarios, copied unchanged because OpenSpec needs the whole modified requirement. Only 10 are new. Keep one change: all four items share the same files (`backlog-view-model.ts`, `backlog-view.tsx`) and the same epic definition (`isEpic`), and the Epic filter, epic progress and Epic grouping only make sense together. Splitting would mean three pull requests that edit the same functions in a row.

## Review bar

The checks prove:

- The filter logic: OR inside a group, AND across groups, Epic from the full list, readiness from `isReady` and `isBlocked`, the offered choices and the dropping of stale choices (unit).
- Loading saved filters, including malformed values (unit).
- Epic progress counting and the Type and Epic groupings (unit).
- On the real Electron app: the Filter menu, its chips, "Clear all", the combination with search and with the board layout, filters surviving a restart, the type, parent and progress badges on rows, the Parent and Subtasks links (including a hidden done subtask and a task hidden by a filter), and the Epic grouping from the menu.

Not verified, accepted risk: visual styling and layout of the menu, chips and badges; keyboard navigation inside the Filter menu; performance on large backlogs.
