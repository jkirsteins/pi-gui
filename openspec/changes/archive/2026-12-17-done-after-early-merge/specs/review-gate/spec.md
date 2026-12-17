## ADDED Requirements

### Requirement: A merged pull request ends a task from review or pr

When a task is in review or pr and its pull request is merged, `set_stage` with `stage: "done"` and no outcome SHALL be accepted, and the task SHALL end as a merged task ends from monitor. When the pull request is not merged, the call SHALL be refused with the message used before this change. Every other stage move SHALL keep its rules.

#### Scenario: Pull request merged during review or pr

- **WHEN** a task with linked backlog task TASK-77 is in review, or in pr, `gh pr view` reports the pull request as MERGED, and the lead calls `set_stage` with `stage: "done"`, a summary and no outcome
- **THEN** the Done card is shown, and after the user approves it the stage is done with no outcome, the lead's title starts with `[Merged]`, `mcp__backlog__task_edit` is called with `id: "TASK-77"` and `status: "Done"`, and the `pi-gui:task-done` event is emitted once with the lead's session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-early-merge.test.ts "a task in review or pr whose pull request is merged ends as merged"`

#### Scenario: Pull request not merged

- **WHEN** a task is in review and `gh pr view` reports the pull request as OPEN, or as CLOSED, or fails with `no pull requests found`, and the lead calls `set_stage` with `stage: "done"`, a summary and no outcome
- **THEN** the reply is exactly `Cannot go from review to done: the next stage is monitor.`, no card is shown, no backlog tool is called, no `pi-gui:task-done` event is emitted, and the task state is unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-early-merge.test.ts "a task in review whose pull request is not merged is still refused done"`
