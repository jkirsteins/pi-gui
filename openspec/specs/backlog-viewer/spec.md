# backlog-viewer Specification

## Purpose

Defines the Backlog view: a read-only viewer for a repository's Backlog.md tasks inside pi-gui, with list and board layouts, sorting, a task detail panel, and ways to start or open the threads that work on a task.

## Requirements

### Requirement: The Backlog item appears only when a repository has a backlog

The sidebar navigation SHALL show a "Backlog" item directly under "Scheduled" when at least one registered repository has a Backlog.md backlog (`backlog/config.yml`, `backlog.config.yml` or `.backlog/config.yml` in its primary checkout), and SHALL NOT show it otherwise. Clicking it SHALL open the Backlog view in the main pane.

#### Scenario: Shown when a repository has a backlog

- **WHEN** the app starts with one registered git repository that has `backlog/config.yml`
- **THEN** the sidebar navigation has a "Backlog" item directly after "Scheduled", and clicking it shows the Backlog view with the title "Backlog"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "backlog nav item is shown when a repository has a backlog"`

#### Scenario: Hidden without any backlog

- **WHEN** the app starts with one registered git repository that has no backlog configuration file
- **THEN** the sidebar navigation has no "Backlog" item
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "backlog nav item is hidden without any backlog"`

### Requirement: The view shows one repository chosen with a repository picker

The Backlog view SHALL show one repository's tasks at a time. A picker next to the title SHALL list each registered repository with a backlog (with its task count and in-progress count) and each registered repository without one (disabled). Worktrees SHALL NOT appear as separate entries.

#### Scenario: Picker lists repositories, not worktrees

- **WHEN** repositories "alpha" and "beta" have backlogs, "gamma" has none, a pi-gui worktree of "alpha" is registered, and the user opens the repository picker in the Backlog view
- **THEN** the picker shows enabled entries "alpha" and "beta", each with "<n> tasks" and "<m> in progress" matching their fixture backlogs, a disabled entry "gamma", and no entry for the worktree
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "repo picker lists repositories with and without a backlog"`

#### Scenario: Choosing another repository shows its tasks

- **WHEN** the Backlog view shows "alpha" and the user picks "beta" in the repository picker
- **THEN** the list shows exactly beta's fixture tasks and the picker reads "beta"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "choosing another repository shows its tasks"`

#### Scenario: The view opens on the selected thread's repository

- **WHEN** a thread in "beta" is selected and the user clicks the "Backlog" navigation item
- **THEN** the Backlog view shows "beta"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "backlog opens on the selected thread repository"`

### Requirement: A worktree uses its repository's backlog

Tasks SHALL be read in the repository's primary checkout, never in a worktree, so a worktree's own copy of `backlog/` is ignored.

#### Scenario: A worktree shows the primary checkout's tasks

- **WHEN** a thread in a pi-gui worktree of "alpha" is selected, the worktree's `backlog/` holds different tasks from alpha's primary checkout, and the user opens the Backlog view
- **THEN** the view shows alpha's primary-checkout tasks, and every `backlog` CLI call recorded by the fake CLI ran in alpha's primary checkout
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "a worktree shows the repository backlog"`

### Requirement: Tasks are read from the Backlog.md CLI's versioned JSON

Tasks SHALL be read with `backlog task list --json`, `backlog task view <ID> --json` and `backlog config get statuses`, run without a shell. Output whose `schemaVersion` is not 1 SHALL be refused with a message naming the version. Archived tasks and drafts SHALL NOT be shown.

#### Scenario: Real CLI output is understood

- **WHEN** the parser is given the `task list --json`, `task view --json` and `config get statuses` outputs captured from Backlog.md 1.57.4 in the fixture folder
- **THEN** it returns every fixture task with its ID, title, status, priority, labels, acceptance-criteria counts, readiness and dates, the detail of a task with comments including each comment's body and date, and the statuses "To Do", "In Progress", "Done" in that order
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-cli.spec.ts --grep "parses output captured from backlog 1.57"`

#### Scenario: Unknown schema version is refused

- **WHEN** the parser is given task list output with `"schemaVersion": 2`
- **THEN** it returns an error whose message contains "schema version 2"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-cli.spec.ts --grep "refuses an unknown schema version"`

#### Scenario: Requests for unknown repositories or malformed IDs are refused

- **WHEN** the main process receives a backlog request for a workspace ID that is not a registered repository, or a task ID such as "TASK-1; rm -rf /", "../x" or "77"
- **THEN** the request is rejected and no `backlog` process is started
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-cli.spec.ts --grep "rejects unknown repositories and malformed task ids"`

### Requirement: CLI problems are shown in the view

When the `backlog` CLI cannot be found, the view SHALL say so and show the install command `npm i -g backlog.md`. When it exits with an error, the view SHALL show its error text. The rest of the app SHALL keep working.

#### Scenario: Missing CLI shows an install hint

- **WHEN** a repository has a backlog, no `backlog` executable is on PATH, and the user opens the Backlog view
- **THEN** the view shows "Backlog.md CLI not found" and "npm i -g backlog.md", and clicking a thread in the sidebar still opens that thread's conversation
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "missing backlog cli shows an install hint"`

#### Scenario: A failing CLI shows its error

- **WHEN** the fake CLI is set to exit with code 1 and print "Backlog config is broken" to stderr, and the user opens the Backlog view
- **THEN** the view shows "Backlog config is broken"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "a failing backlog cli shows its error"`

### Requirement: The view refreshes when backlog files change

While the Backlog view is open, a change to any file under the shown repository's `backlog/` folder SHALL refresh the tasks without user action.

#### Scenario: A new task appears without reloading

- **WHEN** the Backlog view shows "alpha" and the test then rewrites alpha's fixture data under `backlog/` to add a task "TASK-99" titled "Added while open"
- **THEN** a row for TASK-99 with that title appears within 5 seconds, without any click
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "the list refreshes when backlog files change"`

### Requirement: The list groups tasks by status

The list layout SHALL group tasks by status in the order the repository configures, each group header showing the status and its task count. Within a group, tasks SHALL follow the chosen sort, by default Backlog.md's manual order (ordinal, then ID number).

#### Scenario: Groups follow configured status order

- **WHEN** the view model is given tasks in statuses "Done", "To Do" and "In Progress" with configured statuses "To Do, In Progress, Done", and tasks with ordinals 3000, 1000 and none in one status
- **THEN** groups come in the order To Do, In Progress, Done, and in that status the tasks come in ordinal order 1000, 3000, then the one without an ordinal
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-view-model.spec.ts --grep "groups by configured status order and sorts by ordinal"`

#### Scenario: Group headers show counts

- **WHEN** the Backlog view shows "alpha", whose fixture has 3 To Do and 2 In Progress tasks
- **THEN** the list shows a "To Do" header with count 3 followed by an "In Progress" header with count 2, each followed by its rows
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "list shows status groups with counts"`

### Requirement: A list row shows the task's key metadata

Each row SHALL show the priority, ID, status, title, up to two labels plus "+<n>" for the rest, acceptance-criteria progress as "<done>/<total>" when the task has criteria, "Blocked" when an unfinished dependency blocks it, the stage of its newest linked thread when one exists, and the time since its last update.

#### Scenario: Row metadata

- **WHEN** the list shows fixture task TASK-2, which has priority high, labels "ui", "sidebar" and "a11y", 1 of 3 criteria checked, an unfinished dependency, and a linked thread titled "[Build] TASK-2: Sidebar polish"
- **THEN** its row shows "TASK-2", its title, labels "ui" and "sidebar" and "+1", "1/3", "Blocked", a "Build" stage badge, a high priority marker and a relative update time
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "a list row shows the task metadata"`

### Requirement: Done tasks are hidden until shown

Tasks in the last configured status SHALL be hidden by default in both layouts. A "Show done tasks" switch in the sort menu SHALL show them.

#### Scenario: Switching done tasks on

- **WHEN** the Backlog view shows "alpha", whose fixture has 2 Done tasks, and the user switches on "Show done tasks"
- **THEN** before the switch no Done group and no Done task row is shown, and after it a "Done" group with count 2 and its two rows are shown
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "done tasks are hidden until show done is switched on"`

### Requirement: Tasks can be sorted and grouped

The sort menu SHALL offer Manual order, Priority (high, medium, low, none), Recently updated (update time, else creation time, newest first), Newest (creation time, newest first) and ID (number ascending); ties SHALL fall back to manual order. It SHALL offer grouping by Status, Priority, Milestone or none.

#### Scenario: Each sort option orders tasks

- **WHEN** the view model sorts a fixed set of tasks by each sort option
- **THEN** each result matches the expected order written in the test, including manual-order tie-breaks
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-view-model.spec.ts --grep "sorts by every sort option"`

#### Scenario: Each grouping option groups tasks

- **WHEN** the view model groups a fixed set of tasks by Priority, by Milestone and by none
- **THEN** priority groups come as High, Medium, Low, No priority; milestone groups come in first-seen order with "No milestone" last; and "none" yields one group with every task
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-view-model.spec.ts --grep "groups by priority milestone and none"`

#### Scenario: Sorting by priority in the app

- **WHEN** the user chooses "Priority" in the sort menu of the Backlog view showing "alpha"
- **THEN** the sort button reads "Priority" and within the To Do group the rows come in high, medium, low order as in the fixture
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "choosing sort by priority reorders the list"`

### Requirement: Search filters tasks

Typing in the search field SHALL show only tasks whose ID, title or a label contains the text, ignoring case. When nothing matches, the view SHALL show "No tasks match".

#### Scenario: Search matches ID, title and label

- **WHEN** the view model filters fixture tasks with "task-2", with a word from one title, and with a label name
- **THEN** each search returns exactly the tasks whose ID, title or labels contain the text, ignoring case
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-view-model.spec.ts --grep "search matches id title and label"`

#### Scenario: No matches

- **WHEN** the user types "zzz-no-such-task" in the search field
- **THEN** no task rows are shown and the view shows "No tasks match"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "search with no matches shows an empty message"`

### Requirement: A board layout shows one column per status

A list/board toggle SHALL switch to a board with one column per configured status (the done column only while done tasks are shown). Cards SHALL show the ID, priority, title, labels, criteria progress and linked-thread stage, ordered by the chosen sort. Grouping SHALL NOT apply on the board.

#### Scenario: Board columns

- **WHEN** the user switches the Backlog view showing "alpha" to the board
- **THEN** columns "To Do" (3 cards) and "In Progress" (2 cards) are shown in that order, there is no "Done" column, and the group-by options are disabled
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "board shows one column per status"`

#### Scenario: A card opens the detail panel

- **WHEN** the user clicks the TASK-2 card on the board
- **THEN** the detail panel opens showing TASK-2 and its title, and the board stays visible beside it
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "board card opens the detail panel"`

### Requirement: Layout and sorting choices are remembered

The chosen layout, sort, grouping and "Show done tasks" setting SHALL be kept when leaving and reopening the view and across an app restart.

#### Scenario: Choices survive a restart

- **WHEN** the user picks the board, sort by Priority and "Show done tasks", quits the app and starts it again with the same profile, and opens the Backlog view
- **THEN** the board is shown, the sort button reads "Priority" and a "Done" column is shown
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "layout and sort choices survive a restart"`

### Requirement: The detail panel shows the whole task

Selecting a task SHALL open a detail panel beside the list or board with: ID, title, status, priority, type, milestone, labels, dependencies (each opens that task), created and updated dates, linked threads, and the rendered description, acceptance criteria with their checked state, implementation plan, implementation notes, final summary, comments (body and date, and author when set) and references. A section with no content SHALL NOT be shown.

#### Scenario: Every field and comment is shown

- **WHEN** the user selects fixture task TASK-3, which has every field set, two comments, a checked and an unchecked criterion, a plan, notes, a final summary and two references
- **THEN** the panel shows each of those values, both comment bodies with their dates in order, and the checked criterion marked as checked
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "detail panel shows all task fields and comments"`

#### Scenario: Empty sections are not shown

- **WHEN** the user selects fixture task TASK-1, which has only a description
- **THEN** the panel has no "Comments", "Implementation notes", "Implementation plan", "Final summary" or "References" section
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "empty detail sections are not shown"`

#### Scenario: HTML in task text does not run

- **WHEN** the user selects fixture task TASK-4, whose description is `Before <img src=x onerror="window.__backlogXss=1"> after`
- **THEN** the detail panel contains no `img` element, `window.__backlogXss` is undefined, and the text "after" is shown
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "html in task text is not rendered"`

#### Scenario: A dependency opens that task

- **WHEN** the detail panel shows TASK-2, which depends on TASK-1, and the user clicks "TASK-1" under "Depends on"
- **THEN** the panel shows TASK-1 and the TASK-1 row is the selected row
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "clicking a dependency opens that task"`

#### Scenario: Keyboard navigation

- **WHEN** the detail panel shows the first To Do task and the list has focus, and the user presses ArrowDown and then Escape
- **THEN** after ArrowDown the panel shows the second To Do task and its row is selected, and after Escape the panel is closed
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "arrow keys move the selection and escape closes the panel"`

### Requirement: A task lists the threads that work on it

A thread SHALL count as working on a task when it belongs to the task's repository (its primary checkout or one of its pi-gui worktrees) and its title carries the task's ID, as the sidebar recognises it. The panel SHALL list those threads with their stage. The main action SHALL be "Open thread" (the most recently active one) when any exist, else "Start thread".

#### Scenario: Matching uses the ID in the title only

- **WHEN** the matcher is given threads titled "[Build] TASK-7: A", "Implementer: TASK-7: A", "[Review] TASK-77: B" and "Fix TASK-7 later" for task TASK-7
- **THEN** it returns exactly the first two threads
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-view-model.spec.ts --grep "linked threads are matched by the id in the title"`

#### Scenario: Open thread opens the newest linked thread

- **WHEN** alpha has threads "[Build] TASK-2: Sidebar polish" and, active more recently, "Implementer: TASK-2: Sidebar polish", and the user selects TASK-2 and clicks "Open thread"
- **THEN** the panel listed both threads, and the app now shows the "Implementer: TASK-2: Sidebar polish" thread
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "a task with threads lists them and opens the newest"`

### Requirement: Start thread fills in New thread without sending

"Start thread" (and "New thread" on a task that has threads) SHALL open New thread for the task's repository with the composer text "Pick up <ID>: <title>". It SHALL NOT send the message or create a thread.

#### Scenario: Start thread prefills the composer

- **WHEN** the user selects TASK-1 in alpha, which has no threads, and clicks "Start thread"
- **THEN** New thread is shown with "alpha" as the project and the composer text "Pick up TASK-1: <TASK-1's title>", and alpha's thread count is unchanged
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "start thread fills in new thread without sending"`

### Requirement: The top bar links a thread to its task

When the selected thread's title carries a task ID, the top bar SHALL show a chip with that ID. Clicking it SHALL open the Backlog view on the thread's repository with that task selected. Threads without an ID SHALL show no chip.

#### Scenario: Chip opens the task

- **WHEN** the thread "[Build] TASK-2: Sidebar polish" in alpha is selected and the user clicks the "TASK-2" chip in the top bar
- **THEN** the Backlog view shows alpha with TASK-2 selected in the list and in the detail panel
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "top bar task chip opens the task"`

#### Scenario: No chip without an ID

- **WHEN** a thread titled "Plain sibling thread" is selected
- **THEN** the top bar has no task chip
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "a thread without a task id has no top bar chip"`

#### Scenario: Unknown task ID

- **WHEN** the thread "[Build] TASK-404: Gone" in alpha is selected, alpha's backlog has no TASK-404, and the user clicks its chip
- **THEN** the Backlog view shows alpha's list, no detail panel, and the notice "TASK-404 was not found in alpha"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "opening an unknown task id shows a not found notice"`

### Requirement: Backlog styling uses only defined theme variables

Every `var(--name)` in the Backlog view's stylesheet SHALL be a theme variable defined for every theme preset and variant, or a custom property declared in a stylesheet under `apps/desktop/src/styles/`.

#### Scenario: Theme variables check

- **WHEN** the unit test reads every `var(--name)` in `apps/desktop/src/styles/backlog.css`
- **THEN** there is at least one, and each is defined as required; the test fails naming any that is not
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-view-model.spec.ts --grep "backlog styles use only defined theme variables"`

### Requirement: Picker counts are cached until backlog files change

Main SHALL serve repeat picker opens from cached counts without the Backlog.md CLI. A change under a repository's `backlog/` or `.backlog/` folder SHALL drop only its counts and close its watcher. Failed reads and reads that overlap a change SHALL not be kept. A removed repository's watcher SHALL close at the next list call. Repositories with a root `backlog.config.yml` SHALL not be cached. A "fake watch" is a test `watch` option that records watchers and sends change events.

#### Scenario: A second picker open runs no CLI

- **WHEN** a `BacklogOwner` with two repositories "alpha" and "beta", with real temp directories where alpha has a `backlog/` folder and beta has a `.backlog/` folder, a fake watch, and an injected `run` that counts its calls, gets `listRepositories({ counts: true })` twice with no change events in between
- **THEN** both calls return the same task count and in-progress count for each repository, and `run` was called only during the first call (two calls per repository)
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a second picker open runs no backlog cli"`

#### Scenario: A backlog file change rereads only that repository

- **WHEN** the counts of "alpha" and "beta" are cached with a fake watch, the injected `run` now reports one more task for beta, the test sends one change event to beta's open watcher, and `listRepositories({ counts: true })` runs; then the test does the same for alpha
- **THEN** beta's watcher is closed right after its event while alpha's stays open; the next list call returns beta's new task count, runs `run` again for beta and not for alpha, and opens one new watcher for beta; alpha's event then reruns `run` for alpha only and returns alpha's new task count
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a backlog file change rereads only that repository"`

#### Scenario: A failed read is retried on the next open

- **WHEN** with a fake watch, the injected `run` fails for "alpha" during the first `listRepositories({ counts: true })` call and succeeds afterwards
- **THEN** the first call returns alpha with `hasBacklog: true` and no counts, the watcher it opened for alpha is closed, and the second call runs the CLI for alpha again and returns its counts
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a failed count read is retried on the next open"`

#### Scenario: A removed repository's cache watcher closes

- **WHEN** the counts of "alpha" and "beta" are cached with a fake watch, then beta is removed from the repository list and `listRepositories({ counts: true })` runs, then alpha is removed too and `listRepositories({ counts: true })` runs again
- **THEN** before beta is removed, beta has exactly one open watcher, which the test records; after the first of these list calls that same recorded watcher is closed and alpha's is open; a following list call runs no CLI for alpha; a change event to alpha's watcher then makes the next list call run the CLI for alpha again; adding beta back makes the next list call run the CLI for beta again; and after both are removed and a list call runs, no fake watcher is open
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a removed repository's cache watcher closes"`

#### Scenario: A change during a count read is not kept

- **WHEN** with a fake watch, the injected `run` for "alpha" waits on a promise; while it waits, the test checks that alpha has exactly one open watcher, sends it one change event, checks that the watcher is now closed, then releases the read
- **THEN** that call returns alpha's counts, and the next `listRepositories({ counts: true })` runs the CLI for alpha again
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a change during a count read is not kept"`

#### Scenario: A repository with a root backlog config is not cached

- **WHEN** with a fake watch, "alpha" has a root `backlog.config.yml` and also a `backlog/` folder with `backlog/tasks/`, and `listRepositories({ counts: true })` runs twice with no change events in between
- **THEN** both calls return alpha's counts, the CLI runs for alpha during both calls, and the fake watch never opened a watcher
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a repository with a root backlog config is not cached"`

#### Scenario: A real file write under backlog reaches the cache

- **WHEN** "alpha" has an empty `backlog/tasks/` folder and "beta" has an empty `.backlog/tasks/` folder; the `watch` option wraps the real `fs.watch`, records every event per watched folder, and passes to the owner's listener only events whose file name ends with `real-alpha.md` or `real-beta.md`; the injected `run` reports as many tasks as there are `.md` files in that repository's tasks folder; both repositories' counts are cached with task count 0; the test writes readiness probe files directly in each watched folder (not in `tasks/`) until that folder's wrapper has recorded a probe event; then `listRepositories({ counts: true })` runs once more and runs the CLI for neither repository; and then the test writes `backlog/tasks/real-alpha.md` under alpha once and `.backlog/tasks/real-beta.md` under beta once
- **THEN** the wrapper passes an event ending in `real-alpha.md` from alpha's `backlog/` watcher and one ending in `real-beta.md` from beta's `.backlog/` watcher to the owner, and the next `listRepositories({ counts: true })` returns task count 1 for alpha and task count 1 for beta
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-picker-cache.spec.ts --grep "a real file write under backlog reaches the cache"`

### Requirement: The picker, the view and the sidebar share one repository list

The Backlog view, its repository picker and the sidebar SHALL read one repository list. Opening the repository picker SHALL refresh that list with counts. A repository that gained a backlog after the list first loaded SHALL then stay selected when the user chooses it. Only the answer to the newest list request SHALL replace the list, so an older answer that arrives late cannot undo a choice.

#### Scenario: A backlog created after the view loaded can be chosen

- **WHEN** pi-gui runs with repositories "alpha" (with a backlog) and "gamma" (without one), "gamma" has a thread titled "[Build] TASK-1: Beta first task", the Backlog view shows "alpha", then the beta fixture backlog is written into "gamma", and the user opens the repository picker and picks "gamma"
- **THEN** the picker entry for "gamma" was enabled with "3 tasks", the picker reads "gamma" and the list shows TASK-1 "Beta first task", and the sidebar row of the gamma thread shows the "Open TASK-1 in Backlog" button
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "a backlog created after the view loaded can be chosen"`

#### Scenario: An older list answer does not undo a newer one

- **WHEN** pi-gui runs with repositories "alpha" (with a backlog) and "gamma" (without one), the Backlog view shows "alpha", the fake CLI holds `task list --json` in both repositories, the user opens the repository picker (its list request has checked every repository and is waiting on alpha's held read) and closes it, the beta fixture backlog is written into "gamma", the window regains focus and main answers that refresh, the user opens the picker again and picks "gamma", and then the held read in "alpha" is released while the one in "gamma" is still held
- **THEN** once main has sent the first picker open's answer and the renderer has applied it, the picker still reads "gamma"; after the read in "gamma" is released, the list shows TASK-1 "Beta first task" and the picker still reads "gamma"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "an older repository list answer does not undo a newer one"`
