## ADDED Requirements

### Requirement: The desktop serves the backlog projects and a watched task list to the phone

The desktop SHALL answer `backlog_projects_request` with the projects that have a backlog. On `backlog_watch` with a project, it SHALL send the task list as `backlog_list` pages that fit the plaintext limit, and again with a new revision after each change, until a watch with no project or the end of the phone view. A list it cannot read SHALL reach the phone as one page with a problem. Details are in design.md, decisions 1 and 3.

#### Scenario: The phone gets the projects that have a backlog

- **WHEN** a phone view with a fake host gets a fake backlog whose repositories are "W1" "pi-gui" with a backlog, "W2" "website" without one, and "W3" with a backlog and a name of 200 characters
- **AND** the phone sends `backlog_projects_request`
- **THEN** the view sends one `backlog_projects` whose projects are "W1" "pi-gui" and "W3" with the first 120 characters of its name, in that order
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-backlog.spec.ts -g "the phone gets the projects that have a backlog"`

#### Scenario: A watched backlog reaches the phone in pages and again after each change until the watch stops

- **WHEN** the fake backlog's repository "W1" has a backlog, and its list has the statuses "To Do" and "Done" and 300 tasks "TASK-1" to "TASK-300" in that order, each with a title of 200 characters, `isReady` false, `createdAt` "2026-12-01T00:00:00Z", no `updatedAt`, and the ordinal 300 minus its number
- **AND** "TASK-1" also has the priority "high", the type "bug", the label "ios", the milestone "v1", the dependency "TASK-2", the parent "TASK-9", `isReady` true, `createdAt` "2026-12-09T17:21:04Z" and `updatedAt` "2026-12-10T10:04:52Z"
- **AND** the phone sends `backlog_watch` for "W1"
- **THEN** the fake records a watch of "W1"
- **AND** the view sends at least two `backlog_list` pages for "W1", all with the same revision, each at most `MAX_PLAINTEXT_BYTES` bytes, each with `total` 300 and the statuses "To Do" and "Done", and each `start` equal to the number of tasks in the pages before it
- **AND** the pages hold "TASK-1" to "TASK-300" in that order
- **AND** "TASK-1" has the priority "high", the task type "bug", the labels "ios", the milestone "v1", the dependencies "TASK-2", the parent "TASK-9", `ready` true, the rank 299, `created` 1796836864 and `updated` 1796897092
- **AND** "TASK-2" has the rank 298, `created` 1796083200, `updated` 1796083200, no `ready` and no other optional field
- **WHEN** the fake reports a change
- **THEN** the view sends the list again in pages with a higher revision
- **WHEN** the phone sends `backlog_watch` with no project, and the fake reports a change
- **THEN** the fake records a watch of nothing, and the view sends no further `backlog_list`
- **WHEN** the phone sends `backlog_watch` for "W1" again, and then the view is disposed
- **THEN** the fake's last recorded watch is of nothing
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-backlog.spec.ts -g "a watched backlog reaches the phone in pages and again after each change until the watch stops"`

#### Scenario: A backlog the desktop cannot read reaches the phone as a problem

- **WHEN** the fake backlog has "W2" without a backlog, "W3" with a backlog whose list read answers `cli-missing` "Backlog.md CLI not found.", and "W4" with a backlog whose list read throws "Unknown backlog repository"
- **AND** the phone sends `backlog_watch` for "W2", then for "W3", then for "W4"
- **THEN** the view sends, in that order, one `backlog_list` for each, each with `start` 0, `total` 0, no tasks, and a higher revision than the one before
- **AND** their problems are `not_found` "This project has no backlog.", `cli_missing` "Backlog.md CLI not found." and `cli_error` "Unknown backlog repository"
- **AND** the fake records no watch of "W2"
- **WHEN** the phone sends `backlog_watch` with the number 7 as project
- **THEN** the view sends nothing for it
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-backlog.spec.ts -g "a backlog the desktop cannot read reaches the phone as a problem"`

### Requirement: The desktop sends a task's text to the phone

The desktop SHALL answer a `backlog_task_request` for a project with a backlog and a valid task id with one `backlog_task_detail`: the task's dates and every text section of the desktop detail, or the problem when it cannot read the task. The message SHALL fit the plaintext limit; the longest texts are cut and end with " [trimmed]". A request with an invalid shape or task id SHALL get no answer. Details are in design.md, decision 3.

#### Scenario: The phone gets a task's text, trimmed to fit one message

- **WHEN** the fake backlog's "W1" has a backlog, and its task "TASK-1" reads with `createdAt` "2026-12-09T17:21:04Z", `updatedAt` "2026-12-10T10:04:52Z", the description "Do **it**.", the criteria "Works" (checked) and "Tested" (not checked), the plan "1. Step", the notes "Noted", the final summary "Done", one comment "Looks good" by "pi" at "2026-12-10T10:00:00Z", and the reference "src/a.ts"
- **AND** the phone sends `backlog_task_request` for "W1" "TASK-1"
- **THEN** the view sends one `backlog_task_detail` for "W1" "TASK-1" equal to the task detail with every field of design.md, decision 2
- **WHEN** "TASK-2" reads with a description of 200000 bytes and the plan "Short", and the phone asks for it
- **THEN** the answer is at most `MAX_PLAINTEXT_BYTES` bytes, its description ends with " [trimmed]", and its plan is "Short"
- **WHEN** "TASK-3" reads as `not-found` "Task TASK-3 not found.", and the phone asks for it, and for "TASK-1" of "W2", which has no backlog
- **THEN** the answers have the problems `not_found` "Task TASK-3 not found." and `not_found` "This project has no backlog."
- **WHEN** the phone sends `backlog_task_request` for "W1" "nope", and one with no project
- **THEN** the view sends nothing for them
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-backlog.spec.ts -g "the phone gets a task's text, trimmed to fit one message"`
