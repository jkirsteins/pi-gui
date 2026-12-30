## ADDED Requirements

### Requirement: An approved plan's tool result says so

The result of `propose_epic_plan` SHALL carry `details.workflowApproved` set to `true` only when the user approved the plan and pi-gui stored the workflow. Every other result SHALL carry no `workflowApproved`.

#### Scenario: Only a stored plan marks its result

- **WHEN** the tool runs with a fake Backlog.md list and a fake card: a valid plan the user approves in thread "a"; the same plan again in thread "a"; an edge waiting on TASK-9 in thread "b"; the valid plan that the user approves in thread "lost-race", where storing the workflow fails because another call stored one first; and the valid plan that the user declines in thread "b"
- **THEN** only the first result has `details.workflowApproved` equal to `true`, and the other four have no `workflowApproved`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "only a stored plan marks its tool result as approved"`
