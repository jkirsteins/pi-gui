# Spec Delta

## MODIFIED Requirements

### Requirement: The backlog update never blocks the stage change

The backlog update SHALL NOT fail or undo the move to done. When `mcp__backlog__task_view` or `mcp__backlog__task_edit` is not in `ctx.tools`, when a call returns `isError: true`, or when the view has no `Status:` line, the plugin SHALL skip the update and add one line to the `set_stage` result that starts with `Backlog task <ID>: skipped,` and says why. It SHALL NOT run the `backlog` command line. When the task state holds no backlog task, the result SHALL say that no backlog task is linked.

#### Scenario: Problems are reported, not raised

- **WHEN** the backlog update runs with no backlog tools in `ctx.tools` (once with no backlog config in the primary checkout, once with one), with `task_view` returning `isError: true` and the text "Task TASK-77 not found.", with a view text that has no `Status:` line, and with `task_edit` returning `isError: true`
- **THEN** each call resolves without throwing, returns a line that starts with `Backlog task TASK-77: skipped,`, and the not-found line contains "Task TASK-77 not found."
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog.test.ts "backlog problems are reported as skipped and never thrown"`

#### Scenario: A failing backlog tool still ends the task

- **WHEN** a lead in stage monitor with `backlogTask: "TASK-77"` calls `set_stage` with `stage: "done"`, the pull request is merged, and the tool context's `mcp__backlog__task_edit` returns `isError: true`
- **THEN** the task state holds stage "done", and the result contains `Stage is now done.` and a line starting with `Backlog task TASK-77: skipped,`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-backlog-close.test.ts "set_stage done still ends the task when the backlog task cannot be updated"`

#### Scenario: No linked backlog task

- **WHEN** a lead in stage monitor with no `backlogTask` calls `set_stage` with `stage: "done"` and the pull request is merged
- **THEN** the stage becomes "done", `ctx.executeTool` is never called, and the result contains `No backlog task is linked, so no backlog task was changed.`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-backlog-close.test.ts "set_stage done with no linked backlog task calls no backlog tool"`
