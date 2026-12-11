## Why

A lifecycle task can be linked to a backlog task with `backlog_task`. When the task ends, the backlog task stays open. TASK-282 and TASK-270 stayed "To Do" after their pull request #65 merged, and the user had to ask about it. The user wants the linked backlog task closed when the work on it finishes.

## What Changes

- When the lead calls `set_stage` with `stage: "done"`, the plugin updates the linked backlog task through the backlog MCP tools the lead already has (`mcp__backlog__task_view` and `mcp__backlog__task_edit`). It calls them from inside `set_stage` with `ctx.executeTool`. In pi-gui these tools go through the app's shared backlog server, so the plugin uses the same channel as the lead and starts no process of its own for the backlog.
  - Merged (no outcome) or `outcome: "completed"`: the backlog task is set to Done with a final summary. For a merge the summary names the pull request number and link. For completed it holds the `reason`.
  - `outcome: "closed"`: the backlog task stays open and gets a note that the attempt was dropped, with the `reason`.
- The backlog update never blocks or fails the stage change. The `set_stage` result says what happened to the backlog task: changed, already done, or skipped and why. When the backlog tools are not callable, it is skipped; there is no fallback to the `backlog` command line.
- Calling done again writes nothing twice: a backlog task that is already Done is left alone, and a drop note that is already there is not added again.
- `lead.md` tells the lead that `set_stage` done closes the linked backlog task, so the lead does not do it by hand.

## Out of scope

- Closing other backlog tasks that a pull request also finished.
- The epic workflow in `apps/desktop/electron/workflows`.
- Closing TASK-282 and TASK-270 themselves.

## Capabilities

### New Capabilities

- `backlog-task-close`: what `set_stage` done does to the linked backlog task.

### Modified Capabilities

None.

## Impact

- `plugins/lifecycle/src/backlog.ts`: new `finishBacklogTask` function.
- `plugins/lifecycle/extensions/lifecycle.ts`: `setStage` takes the tool context and calls `finishBacklogTask` after the state is written at done.
- `plugins/lifecycle/prompts/lead.md`: one line in the Done section.
- Tests: `plugins/lifecycle/test/backlog.test.ts`, new `plugins/lifecycle/test/lifecycle-backlog-close.test.ts`, `plugins/lifecycle/test/prompts.test.ts`.
