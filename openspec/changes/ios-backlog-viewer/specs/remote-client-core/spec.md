## ADDED Requirements

### Requirement: The backlog list sorts, groups and filters like the desktop Backlog view

The core SHALL compute the backlog list from the shown project's tasks with the rules of the desktop's `backlog-view-model.ts`: the search, the five sorts, the six groupings, the type, epic, priority, label, milestone and ready/blocked filters with their choices, the "show done" toggle and the blocked marks. A shared fixture SHALL prove that the core and the desktop functions give the same groups. Details are in design.md, decisions 1, 5 and 7.

#### Scenario: The core gives the desktop's groups for every fixture case

- **WHEN** the desktop test computes the generated part of `crates/pi-remote-core/tests/fixtures/backlog-view.json` from its summaries and cases with the desktop functions, as design.md, decision 7 says
- **THEN** it equals the stored generated part
- **WHEN** the Rust test runs each case of the fixture through a core paired on version 10, with the generated tasks as the shown project's list and the case's filter keys tapped in order
- **THEN** for each case the backlog view has the case's groups with their keys, labels and row ids in order, the case's filter choices with their keys, groups, labels and active flags in order, and a `blocked` mark on exactly the rows the case names as blocked
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/backlog-phone-parity.spec.ts -g "the phone backlog fixture matches the desktop backlog view model" && node scripts/check-cargo-test.mjs pi-remote-core backlog backlog_view_matches_the_desktop_fixture`

### Requirement: The backlog screen watches the shown project and collects its pages

On version 10 or in the demo, opening the backlog SHALL ask for the projects and show the last shown project, or else the first. The core SHALL watch the shown project and show a list only once all pages of its newest revision arrived. It SHALL watch again after a reconnect and stop when the backlog closes. Below version 10 it SHALL offer no backlog and send no backlog message. Details are in design.md, decisions 4 and 6.

#### Scenario: The backlog watches the shown project and shows only complete lists

- **WHEN** the core is paired on a session of version 10, the desktop sends a snapshot with the projects P1, P2 and P3, and the shell sends `OpenBacklog`
- **THEN** `backlog_available` is true, the core sends `backlog_projects_request`, and the backlog view has the title "Backlog", no projects and the message "Loading tasks..."
- **WHEN** the desktop answers `backlog_projects` with no projects
- **THEN** the message is "No backlog yet" with the detail "None of your folders has a Backlog.md backlog."
- **WHEN** the shell sends `CloseBacklog` and `OpenBacklog`, and the desktop answers `backlog_projects` with P1 "One" and P2 "Two"
- **THEN** the core sends `backlog_watch` with no project, then `backlog_projects_request`, then `backlog_watch` for P1
- **AND** the view lists P1, selected, and P2, its title is "One", and its message is "Loading tasks..."
- **WHEN** the desktop sends a `backlog_list` for P1 with the revision 1, `start` 0, `total` 3, the statuses "To Do" and "Done", and the tasks TASK-1 and TASK-2, both "To Do"
- **THEN** the message is still "Loading tasks..." and there are no groups
- **WHEN** the desktop sends the revision 1 page with `start` 2 and the task TASK-3
- **THEN** the view has no message and one group "To Do" with TASK-1, TASK-2 and TASK-3
- **WHEN** the desktop sends a revision 2 page with `start` 0, `total` 2 and TASK-1, then a revision 1 page with `start` 1 and TASK-9, then a complete revision 3 list for P2
- **THEN** the view still shows TASK-1, TASK-2 and TASK-3
- **WHEN** the desktop sends the revision 2 page with `start` 1 and TASK-2
- **THEN** the view shows TASK-1 and TASK-2
- **WHEN** the shell sends `SearchBacklog` "x" and then `PickBacklogProject` P2
- **THEN** the core sends `backlog_watch` for P2, and the view's query is empty, its title is "Two" and its message is "Loading tasks..."
- **WHEN** the desktop sends a page for P2 with the problem `cli_missing` "Backlog.md CLI not found."
- **THEN** the message has the title "Backlog.md CLI not found", the detail "The Backlog view reads tasks through the backlog command. Install it with:" and the command "npm i -g backlog.md"
- **WHEN** the core reconnects on a new session of version 10
- **THEN** it sends `backlog_watch` for P2
- **WHEN** the shell sends `CloseBacklog`, then `OpenBacklog`, and the desktop answers `backlog_projects` with P1 and P2
- **THEN** the core sends `backlog_watch` with no project, then `backlog_projects_request`, then `backlog_watch` for P2, the last shown project
- **WHEN** the core reconnects to a desktop of version 9 while the backlog of P2 is open
- **THEN** `backlog_available` is false and the view has no backlog
- **WHEN** the shell then sends `PickBacklogProject` P1, `OpenBacklogTask` for P1 "TASK-1", `CloseBacklog` and `OpenBacklog`
- **THEN** the core sends no backlog message, and the view has no backlog
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core backlog the_backlog_watches_the_shown_project_and_shows_only_complete_lists`

### Requirement: The task detail follows the list and shows every section

Opening a task SHALL show the backlog of its project. When a complete list holds the task, the core SHALL ask for its text, and again after each new list. The detail SHALL show the desktop detail's properties and sections, with markdown blocks in which images are text and Mermaid fences are code. A task missing from the list SHALL show a not-found notice. An answer for another task SHALL be ignored. Details are in design.md, decisions 4 and 6.

#### Scenario: The open task is asked for after each list and shows every section

- **WHEN** the core is paired on a session of version 10 with the project P1, and the shell sends `OpenBacklogTask` for P1 "task-2"
- **THEN** the core sends `backlog_projects_request` and `backlog_watch` for P1, and the detail has the id "task-2" and is loading
- **WHEN** the desktop answers `backlog_projects` with P1 "One" and sends one complete list for P1 with the statuses "To Do" and "Done" and, in this order, TASK-1 ("Done"), TASK-2 ("To Do", the title "Two", the priority "high", the task type "bug", the label "ios", the dependencies TASK-1, TASK-3 and TASK-9, the parent TASK-5), TASK-4 ("To Do", the parent "task-2"), TASK-3 ("To Do", the parent "TASK-2") and TASK-5 ("To Do")
- **THEN** the core sends `backlog_task_request` for P1 "TASK-2"
- **AND** the detail has the id "TASK-2", the title "Two", the status "To Do", the priority "High", the type "Bug", the milestone "None", the labels "ios", the depends-on links TASK-1 (found, not open), TASK-3 (found, open) and TASK-9 (not found), the parent link TASK-5 (found, open), the subtask links TASK-3 and TASK-4 in that order, and it is loading
- **WHEN** the desktop answers `backlog_task_detail` for P1 "TASK-2" with the description "Do **it**.\n\n![shot](/tmp/shot.png)", the criteria "Works" (checked) and "Tested", the plan "```mermaid\ngraph TD\n```", the notes "Noted", the summary "Done", one comment "Fine" by "pi" at "2026-12-10T10:00:00Z", and the reference "src/a.ts"
- **THEN** the detail is not loading
- **AND** its description has a paragraph with a bold span "it", and no block of it is an image
- **AND** its plan is one code block of the language "mermaid", and no block of it is a diagram
- **AND** its criteria are "Works" checked and "Tested" not checked, its notes and summary are one paragraph each, its one comment has the author "pi", the date "2026-12-10T10:00:00Z" and one paragraph "Fine", and its references are "src/a.ts"
- **WHEN** the desktop answers `backlog_task_detail` for P1 "TASK-1"
- **THEN** the detail does not change
- **WHEN** the desktop sends a new complete list for P1 in which TASK-2 is "Done"
- **THEN** the core sends `backlog_task_request` for P1 "TASK-2" again, and the detail's status is "Done"
- **WHEN** the shell sends `OpenBacklogTask` for P1 "TASK-1", and the desktop answers it with the problem `cli_error` "boom"
- **THEN** the core sends `backlog_task_request` for P1 "TASK-1", no `backlog_watch`, and the detail has the id "TASK-1", the problem "boom" and is not loading
- **WHEN** the shell sends `OpenBacklogTask` for P1 "TASK-99"
- **THEN** the core sends no `backlog_task_request`, and the detail has the notice "TASK-99 was not found in One."
- **WHEN** the shell sends `CloseBacklogTask`
- **THEN** the view has a backlog and no detail
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core backlog the_open_task_is_asked_for_after_each_list_and_shows_every_section`
