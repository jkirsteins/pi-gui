## Why

An epic workflow fixes its list of subtasks when the user approves the plan with `propose_epic_plan`. A subtask filed under the parent task later never joins the workflow and never starts. Real case: the TASK-281 epic runs as a workflow now. Its spike subtask TASK-276 filed TASK-281.1 to TASK-281.4 under TASK-281, and the workflow cannot pick them up. The running TASK-281 workflow thread must take them in without a restart, a new thread, or a migration of the saved workflow record. Backlog task: TASK-300.

## What Changes

- `update_epic_plan` gets a new optional parameter `add`: a list of subtask IDs.
- Each added ID must be a subtask of the workflow's parent task in the backlog and must not be in the workflow yet. Otherwise the tool refuses with no card, names the ID and the problem, and changes nothing.
- An added subtask gets its title and ordinal from the backlog, like in `propose_epic_plan`. It is merged when its backlog status is the final status, and waiting otherwise.
- `edges` keeps its meaning: the full new list of edges of the subtasks that have not started. Added subtasks count as not started. Without `edges`, added subtasks wait on nothing and the current edges stay. The cycle check covers the added subtasks.
- The user approves on the same card as other plan changes. The card shows the new rows and a line "Add: <IDs>.".
- A change is refused, as today, when the workflow changed while the card was open. This also covers an added subtask that joined the workflow while the card was open.
- The runner starts added subtasks like any other subtask. The runner code does not change.
- The tool's description and the workflow agent instructions say that subtasks filed under the parent after approval can be added with `update_epic_plan`, after the user agrees.

## Capabilities

### New Capabilities

### Modified Capabilities

- `epic-workflow`: `update_epic_plan` can add subtasks of the parent task to a running workflow.

## Impact

- `apps/desktop/contracts/workflows.ts`: `PlanChange` gets `add`; `changePlan` appends the added nodes.
- `apps/desktop/electron/workflows/workflow-runtime.ts`: `createUpdateEpicPlanTool` reads the backlog for added IDs, builds the new nodes and shows "Add:" on the card.
- `apps/desktop/electron/workflows/workflow-agent-prompt.ts`: one sentence about new subtasks changes.
- Tests: `apps/desktop/tests/unit/workflow-plan.spec.ts` and `apps/desktop/tests/unit/workflow-runner.spec.ts`.
- The saved workflow record keeps its shape. No migration.

## Left out

- The runner noticing new subtasks by itself and telling the workflow thread. The user chose the smallest fix.
- A board button to add subtasks. Same reason.
- Removing subtasks from the backlog, or moving them to another parent. Not asked for.
- Nested epics (TASK-332). A separate task.
