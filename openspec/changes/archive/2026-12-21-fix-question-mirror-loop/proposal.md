## Why

The workflow thread of an epic records the questions of its subtask leads. When a lead's question ends, pi-gui writes its outcome into the workflow thread. That write is itself a new outcome event, now in the workflow thread. pi-gui handles it like a lead's outcome and writes it again, forever. The user's workflow thread "Implement epic TASK-360" grew to about 443 MB with about 23,000 copies of two outcomes, "Yes, that's right" and "Confirm", written about every 0.5 s. Every write also publishes the app state again, to every window and to the paired phone.

## What Changes

- pi-gui remembers which lead asked each mirrored question.
- An outcome is mirrored to the workflow thread only when it comes from the lead that asked the question.
- An outcome is mirrored at most once per question.
- The outcome event that the mirror write itself causes in the workflow thread is ignored.
- Questions in threads that are not part of a workflow are recorded as today.

Not in this change: the user's existing 443 MB session file stays as it is. No cleanup of duplicate records that are already written. The phone thread-list budget issue is another task.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `epic-workflow`: a lead question's outcome is recorded in the workflow thread exactly once.

## Impact

- `apps/desktop/electron/workflows/app-store-workflows.ts`: `mirrored` entries and `mirrorLeadOutcome`.
- `apps/desktop/electron/application/app-store.ts`: `handleSessionEvent` passes the event's session.
- `apps/desktop/tests/unit/workflow-questions.spec.ts`: one new test; the existing outcome test passes the lead.
