## Why

The epic workflow board groups subtasks into steps by dependency depth. Each group has the heading "Step 1", "Step 2", and so on. A bare number says nothing about what the group delivers. The user wants each step to be a milestone whose heading names its outcome, for example "Reusable Rust libraries".

The user chose to let the workflow lead name each milestone in the plan. Steps stay depth-based.

## What Changes

- `propose_epic_plan` takes `milestones`: one name per step, in step order. It refuses a plan without names, with the wrong number of names, or with an empty name. The refusal lists the computed steps and the subtasks in each, so the lead can fix the call in one more try.
- The plan approval card lists each milestone name with its subtasks. The user approves the names with the plan.
- The names are stored with the workflow, so they survive an app restart.
- `update_epic_plan` takes `milestones` too. A call can only rename. A workflow stored without names can get names this way.
- When an update moves subtasks between steps and the workflow has names, the update must give new names. Otherwise it is refused and lists the new steps. A stored name never ends up on another group of subtasks.
- The board heading of a step shows its milestone name. The round marker keeps the step number, or the check when the step is complete. A step with no name shows "Step N", so workflows stored before this change still render.
- The tool descriptions tell the lead to name each milestone by its outcome, not by a number or by task IDs.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `epic-workflow`: plans and plan changes carry milestone names, the store keeps them, the cards show them, and the board heads each step with its name.

## Impact

- `apps/desktop/contracts/workflows.ts`: `WorkflowRecord.milestones`, `PlanChange.milestones`.
- `apps/desktop/contracts/workflow-order.ts`: new pure functions `milestoneName`, `checkMilestones`, `nextMilestones`.
- `apps/desktop/electron/workflows/workflow-runtime.ts`: both tools, their descriptions and the card text.
- `apps/desktop/electron/workflows/app-store-workflows.ts`: `changeWorkflow` saves the names.
- `apps/desktop/src/features/workflows/workflow-board.tsx`: the step heading.
- Tests: `tests/unit/workflow-plan.spec.ts`, `tests/unit/workflow-order.spec.ts`, `tests/core/epic-workflow.spec.ts`, and the existing `propose_epic_plan` calls in `tests/unit/runtime-bridges.spec.ts`.
- No change to the workflows file version. Old records have no `milestones` field and still load.
