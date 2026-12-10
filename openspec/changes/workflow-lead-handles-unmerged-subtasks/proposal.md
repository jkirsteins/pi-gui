# Proposal

Backlog task: TASK-290.

## Why

The user ran the epic TASK-281 as an epic workflow. Its first subtask, TASK-274, was already fixed on `jk`. Its lead ended with `set_stage done`, outcome `completed` (nothing to merge). The workflow then stopped. Every other subtask shows "Waiting on TASK-274" forever, and the workflow thread was never told. The user cannot drive the epic from the workflow thread.

The causes, read in the code:

- `subtaskResult` in `apps/desktop/electron/workflows/workflow-scheduler.ts` saves every lead that ends with an outcome as failed, also `completed`. A saved failed result never changes.
- Only a merged dependency unblocks a subtask (`blockingDependencies` in `apps/desktop/contracts/workflows.ts`).
- The runner in `apps/desktop/electron/workflows/app-store-workflows.ts` never tells the workflow thread anything. Lead start failures are also saved as failed in silence.
- `propose_epic_plan` refuses in a thread that already runs a workflow, so the plan cannot change.
- The board shows "Waiting on TASK-274" for a dependency that will never merge.

The live workflow file `~/Library/Application Support/pi/workflows.json` holds TASK-274 as failed. Its lead's task state is at done with outcome completed.

## What Changes

- A lead that ends with outcome `completed` counts as merged. Its dependents start with no question.
- A subtask saved as failed becomes merged on the next pass when its lead's task state is at done with outcome `completed` or no outcome. This recovers TASK-274 in the live TASK-281 workflow with no user action.
- When a subtask ends without a merge, the runner sends the workflow thread one message. For `completed` it is a short note that needs no action. For `closed` and for a lead that could not start, the message says that the waiting subtasks stay blocked, tells the agent to ask the user with `ask_user` first, and names `update_epic_plan`. Messages go one at a time, and the runner does not wait for the workflow thread's run.
- The runner waits for each new lead's first message only until the lead has it, not until the lead's run ends. Today it waits for the run, so leads start one at a time, each after the user answers the previous lead's first question. A brief the lead does not get fails the subtask and tells the workflow thread. The lead is saved only after it has its brief, so a restart in between fails the subtask instead of leaving it running.
- The lifecycle saves the lead's ending reason in its task state, so the message can quote it.
- A new tool `update_epic_plan` lets the workflow thread change its plan after the user approves a card: count failed subtasks as done, drop waiting subtasks, and replace the edges of subtasks that have not started. `propose_epic_plan` in a workflow thread now points to it.
- The board shows "Blocked: <IDs> ended without a merge" for a waiting subtask with a failed dependency.

Out of scope: starting a failed subtask again (the user dropped retry), the sidebar activity dot, other card kinds on the board, and changing the concurrency.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `epic-workflow`: completed counts as merged, failed records recover, the workflow thread is told about endings without a merge, the runner no longer waits for a lead's first run, the tool `update_epic_plan`, and the board's blocked status.
- `task-stages`: an ending without a merge also saves the reason in the task state.

## Impact

- `apps/desktop/contracts/workflows.ts`, `apps/desktop/electron/workflows/*`, `apps/desktop/electron/runtime/runtime-bridges.ts`, `apps/desktop/electron/main.ts`, `apps/desktop/electron/application/app-store.ts`, `apps/desktop/src/features/workflows/workflow-board.tsx`.
- `plugins/lifecycle/src/state.ts`, `plugins/lifecycle/extensions/lifecycle.ts`.
- Tests: `apps/desktop/tests/unit/workflow-scheduler.spec.ts`, `workflow-runner.spec.ts`, `workflow-plan.spec.ts`, `apps/desktop/tests/core/epic-workflow.spec.ts`, `plugins/lifecycle/test/lifecycle-close.test.ts`, `plugins/lifecycle/test/state.test.ts`.
