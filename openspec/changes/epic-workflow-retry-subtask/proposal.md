## Why

A subtask of an epic workflow can get stuck with no way back. In the TASK-347 workflow the disk filled up, and the lead of TASK-347.2 failed to start (`ENOSPC`). The runner saved TASK-347.2 as failed. After space was freed, `update_epic_plan` offered nothing useful: `add` refuses ("already in the workflow"), `drop` refuses ("only a waiting subtask can be dropped"), and `satisfied` counts the subtask as done with no work, so its dependents would start on nothing. Running the task in a separate thread takes it off the board, and its cards stop showing in the workflow thread.

Retry existed once and was removed in PR #69 (TASK-290). The user now wants it back, with a narrower scope.

## What Changes

- A failed or running subtask can be retried after the user approves one card. A retry gives the subtask a fresh lead inside the workflow.
- Two entry points with the same result:
  - A Retry button on the workflow board, next to each failed or running subtask row. It asks with the native confirm dialog.
  - A new `retry` list on the `update_epic_plan` tool. It asks with the tool's confirm card.
  - Both show the same retry text and call the same owner method.
- An approved retry sets the subtask back to waiting. It keeps its dependencies. It loses its lead link, its error and its `leadArchived` mark. The runner starts a fresh lead by its normal rules (dependencies merged, a slot free).
- For a running subtask, the card says the old lead and its workers will be stopped. pi-gui stops them before it saves the retry, so no new lead can start while the old one runs.
- The old lead thread, its worktree, its branch and any pull request are kept. Retry deletes and archives nothing. The old lead is no longer linked to the workflow, so it shows as its own top-level thread, and its later task state never changes the subtask.
- Retry is refused for waiting subtasks (nothing to retry) and merged ones (file a follow-up subtask instead). A declined card, or a card whose subtask status changed while it was open, changes nothing.
- Every plan change, retry included, now runs between runner passes. So a pass that read a subtask before the retry can never overwrite the retry with its old copy (the race from PR #69, review finding 1).
- The notice about a failed subtask and the tool description name retry.

Unchanged: how leads start, how results are read, the cut-off start rule after a restart, and the existing `satisfied`, `drop`, `add`, `edges` and `milestones` behaviour.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `epic-workflow`: a user-approved retry of a failed or running subtask; the "never a second lead" rule now covers only leads pi-gui starts on its own; `update_epic_plan` gains `retry`; the failed-subtask notice names retry.

## Impact

- `apps/desktop/contracts/workflows.ts`: `PlanChange.retry`, `changePlan` rules, a shared `retryNote` text.
- `apps/desktop/electron/workflows/app-store-workflows.ts`: `changeWorkflow` runs on the pass chain and stops running leads first; new host method `stopLeadTree`; `endingNotice` text.
- `apps/desktop/electron/workflows/workflow-runtime.ts`: `retry` parameter, card lines, description.
- `apps/desktop/electron/application/app-store.ts`: wires `stopLeadTree`, adds `retryWorkflowSubtask`.
- `apps/desktop/contracts/ipc.ts`, `apps/desktop/electron/preload.ts`, `apps/desktop/electron/ipc/register-desktop-ipc.ts`: one new call, `retryWorkflowSubtask`.
- `apps/desktop/src/features/workflows/workflow-board.tsx`, `apps/desktop/src/styles/workflows.css`: the Retry button.
- Tests: `workflow-plan.spec.ts`, `workflow-runner.spec.ts`, `tests/helpers/workflow-runner-fixture.ts` and other fake hosts (new host method), `tests/core/epic-workflow.spec.ts`.
