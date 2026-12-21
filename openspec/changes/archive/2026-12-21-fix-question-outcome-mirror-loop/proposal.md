## Why

A lead's question outcome is copied into the workflow thread again and again, forever. `handleSessionEvent` in `apps/desktop/electron/application/app-store.ts` calls `mirrorLeadOutcome` for every appended question record that has an outcome. That includes the copy that the mirror itself appends to the workflow thread. `mirrorLeadOutcome` in `apps/desktop/electron/workflows/app-store-workflows.ts` finds the question id in its `mirrored` map every time and appends again. Each append fires a new event. The loop writes 2 to 3 records per second. One real session file grew to 442 MB.

## What Changes

- The workflow owner records each mirrored question's outcome in the workflow thread at most once.
- A later outcome event for the same question writes nothing. This covers the echo event from the workflow thread's own copy.
- The question itself is still mirrored once, as today.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `epic-workflow`: adds the rule that a lead question's outcome is recorded in the workflow thread only once.

## Impact

- `apps/desktop/electron/workflows/app-store-workflows.ts`: `mirrorLeadOutcome` keeps a set of question ids whose outcome it already wrote.
- `apps/desktop/tests/unit/workflow-questions.spec.ts`: one new test.
- Existing session files are not changed.
