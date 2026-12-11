# backlog-task-close Specification

## Purpose

TBD - created by archiving change close-backlog-task-on-done. Update Purpose after archive.

## Requirements

### Requirement: Done updates the linked backlog task

When `set_stage` moves a task with a linked backlog task to done, the plugin SHALL update that backlog task by calling the backlog MCP tools `mcp__backlog__task_view` and `mcp__backlog__task_edit` through `ctx.executeTool`. Merged and completed tasks SHALL set it to Done with a final summary. Closed tasks SHALL leave it open and append a drop note. A backlog task already Done SHALL be left unchanged, and a drop note SHALL not be added twice.

#### Scenario: A merged task closes its backlog task

- **WHEN** `mcp__backlog__task_view` shows "TASK-77" with a `Status:` line with the status "To Do", `gh pr view --json number,url` gives number 65 and url "https://example.invalid/pull/65", and the task ends merged
- **THEN** `mcp__backlog__task_edit` is called with `{ "id": "TASK-77", "status": "Done", "finalSummary": "Merged in pull request #65: https://example.invalid/pull/65" }`, and the report line is `Backlog task TASK-77: set to Done with a final summary.`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog.test.ts "a merged task sets its backlog task to done with the pull request in the final summary"`

#### Scenario: A completed task closes its backlog task with the reason

- **WHEN** `mcp__backlog__task_view` shows "TASK-77" with a `Status:` line with the status "In Progress" and the task ends with `outcome: "completed"` and reason "The spike works"
- **THEN** `mcp__backlog__task_edit` is called with `{ "id": "TASK-77", "status": "Done", "finalSummary": "Completed without a merge: The spike works" }`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog.test.ts "a completed task sets its backlog task to done with the reason in the final summary"`

#### Scenario: A closed task leaves its backlog task open with a note

- **WHEN** `mcp__backlog__task_view` shows "TASK-77" with a `Status:` line with the status "To Do", and the lifecycle task "Fix pnpm check" ends with `outcome: "closed"` and reason "The approach failed"
- **THEN** `mcp__backlog__task_edit` is called with `{ "id": "TASK-77", "notesAppend": ["Lifecycle task \"Fix pnpm check\" was dropped: The approach failed"] }` and no `status`, and the report line is `Backlog task TASK-77: left open, note added.`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog.test.ts "a closed task leaves its backlog task open and appends a drop note"`

#### Scenario: Calling done again writes nothing twice

- **WHEN** the view shows a `Status:` line with the status "Done" and the task ends merged, completed or closed; or the view shows an open status, the task ends closed and the view text already contains the same drop note
- **THEN** `mcp__backlog__task_edit` is not called, and the report line says the backlog task was left unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog.test.ts "a backlog task already done or already noted is left unchanged"`

### Requirement: The backlog update never blocks the stage change

The backlog update SHALL NOT fail or undo the move to done. When `mcp__backlog__task_view` or `mcp__backlog__task_edit` is not in `ctx.tools`, when a call returns `isError: true`, or when the view has no `Status:` line, the plugin SHALL skip the update and add one line to the `set_stage` result that starts with `Backlog task <ID>: skipped,` and says why. It SHALL NOT run the `backlog` command line. When the task state holds no backlog task, the result SHALL say that no backlog task is linked.

#### Scenario: Problems are reported, not raised

- **WHEN** the backlog update runs with no backlog tools in `ctx.tools` (once with no backlog config in the primary checkout, once with one), with `task_view` returning `isError: true` and the text "Task TASK-77 not found.", with a view text that has no `Status:` line, and with `task_edit` returning `isError: true`
- **THEN** each call resolves without throwing, returns a line that starts with `Backlog task TASK-77: skipped,`, and the not-found line contains "Task TASK-77 not found."
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog.test.ts "backlog problems are reported as skipped and never thrown"`

#### Scenario: A failing backlog tool still ends the task

- **WHEN** a lead in stage monitor with `backlogTask: "TASK-77"` calls `set_stage` with `stage: "done"`, the pull request is merged, and the tool context's `mcp__backlog__task_edit` returns `isError: true`
- **THEN** `.pi/task/state.json` holds stage "done", and the result contains `Stage is now done.` and a line starting with `Backlog task TASK-77: skipped,`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-backlog-close.test.ts "set_stage done still ends the task when the backlog task cannot be updated"`

#### Scenario: No linked backlog task

- **WHEN** a lead in stage monitor with no `backlogTask` calls `set_stage` with `stage: "done"` and the pull request is merged
- **THEN** the stage becomes "done", `ctx.executeTool` is never called, and the result contains `No backlog task is linked, so no backlog task was changed.`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-backlog-close.test.ts "set_stage done with no linked backlog task calls no backlog tool"`

### Requirement: The lead is told that done closes the backlog task

The Done section of the lead's instructions SHALL say that `set_stage` with `stage: "done"` closes or notes the linked backlog task, and that the lead must not change it by hand.

#### Scenario: lead.md mentions the backlog update at done

- **WHEN** `plugins/lifecycle/prompts/lead.md` is read
- **THEN** its Done section contains `set_stage`, `backlog task` and the words "by hand"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead is told that done updates the linked backlog task"`
