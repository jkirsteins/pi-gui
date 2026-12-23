## Why

A task whose pull request is merged while the task is still in review or pr can never reach Done. The gate into monitor needs an open pull request. `set_stage done` with no outcome is refused because the next stage is monitor. `set_stage done` with an outcome is refused because the pull request is merged. The task is stuck. In an epic workflow a stuck lead also holds a concurrency slot forever. Real case: backlog TASK-360.31, whose pull request #176 was merged during review.

## What Changes

- From review or pr, `set_stage` with `stage: "done"` and no outcome is accepted when the task's pull request is merged.
- The task then ends like a normal merged task: the existing merged gate, the usual Done card, the `[Merged]` lead title, the linked backlog task set to Done, and the `pi-gui:task-done` event.
- When the pull request is open, closed without merge, or missing, nothing changes: the call is refused with the same message as today.

Not changing: every other stage move and gate, how checks run, the checks waiver, the epic workflow's scheduling, and the broader rescue hatch for stuck tasks (backlog TASK-366).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `review-gate`: a merged pull request ends a task from review or pr.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts`: `setStage` lets review or pr go to done when `merged()` passes.
- `plugins/lifecycle/test/lifecycle-early-merge.test.ts`: new test file.
