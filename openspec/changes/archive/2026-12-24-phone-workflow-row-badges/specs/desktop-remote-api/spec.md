## ADDED Requirements

### Requirement: The projection sends the sidebar's progress text for a workflow thread

The summary of an epic workflow thread SHALL carry `workflow_progress`: the `workflowProgress` text of the same thread in the desktop sidebar model. Every other summary SHALL have no `workflow_progress`. When the workflow changes, the next projection SHALL carry the new text.

#### Scenario: A workflow thread carries the sidebar's progress text and it follows the workflow

- **WHEN** the projection is built from a state with a workflow thread F whose workflow has four subtasks: one merged, one failed, one running with a started lead S, and one waiting, and a plain thread P
- **THEN** F's summary has `workflow_progress` "1 of 4 merged - 1 failed - 1 running", equal to F's `workflowProgress` in `buildThreadSidebarModel` of the same state
- **AND** the summaries of P and S have no `workflow_progress` key
- **WHEN** the running subtask becomes merged and the projection is built again
- **THEN** F's summary has `workflow_progress` "2 of 4 merged - 1 failed"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "a workflow thread carries the sidebar's progress text"`
