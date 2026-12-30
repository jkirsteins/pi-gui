## Why

The epic workflow thread is a lifecycle lead. It answers subtask leads' questions for the user. A wrong answer flows into a subtask's design and nobody sees it. Since TASK-423.1, every lead runs at `medium`. The workflow thread should think harder. Epic threads are only about 2 to 3% of spend, so `high` costs little there. Backlog task: TASK-423.2 (part of TASK-423).

## What Changes

- `propose_epic_plan` marks its tool result when the user approved the plan and pi-gui stored it: `details: { workflowApproved: true }`. Every other result keeps `details: {}`.
- The lifecycle plugin watches tool results. When a lifecycle task lead gets such a result, it sets the thread's effort to `high`, unless the user picked an effort in the New thread composer (flag `pi-gui-effort-picked`). This happens once.
- The plugin never sets the effort back and never sets `high` again, at later turns or after a restart. An effort the user sets later stays.
- No "workflow ended" state. The thread keeps `high` after the last subtask merges.
- Subtask leads started by a workflow, and leads with no workflow, keep the lead default (`medium`). The role table does not change. Existing scenarios already cover both: "Workflow and start_thread leads get the table model and effort" and "A lead with untouched pickers gets the table model and effort".

Out of scope: a "Default" option in the model and effort pickers (a separate subtask under TASK-423), and any change to the role table or to threads outside the lifecycle.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-models`: a lead's effort is set at role assignment and, once more, when its epic plan is approved.
- `epic-workflow`: the `propose_epic_plan` result says when a plan was approved and stored.

## Impact

- `apps/desktop/electron/workflows/workflow-runtime.ts` (`createProposeEpicPlanTool`): the approved result carries `details.workflowApproved`.
- `plugins/lifecycle/extensions/lifecycle.ts`: the `tool_result` handler raises the lead to `high`.
- Tests: `apps/desktop/tests/unit/workflow-plan.spec.ts`, `plugins/lifecycle/test/lifecycle-lead-model.test.ts`.
