## Why

When pi-gui stops while a task's lead is in the middle of a turn, the launch after it only sets the thread to idle. The lead gets no message, so the task stops for good and nothing shows why. A worker that was cut off is reported to its parent, and a question that was cut off is asked again, but a lead has no parent and may have had no question open.

Found on 2026-12-29: a restart cut two leads off during `set_stage` into "monitor". Their pull requests never joined the merge queue, and their babysitters waited for a lead that would never act. The user asked for this change directly; no backlog task is linked.

## What Changes

- **A cut-off lead is told and continues.** At launch, each task lead that the catalog lists as running gets one thread message from pi-gui. It says the turn was cut off, that a running tool call has no result, and to check the state of the work and continue.
- **A question to ask again comes first.** A lead that gets the message about its cut-off questions gets only that message.

Not changing: threads that are not the lead of a task (a Freeform thread, a worker, a thread in the primary checkout) get no such message, as before.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-state`: a new requirement for a lead cut off by pi-gui stopping.

## Impact

- `apps/desktop/electron/conversation/cut-off-questions.ts`: `CUT_OFF_TURN_NOTICE` and `cutOffNotice`.
- `apps/desktop/electron/application/app-store.ts`: the launch step that asked cut-off questions again now also tells cut-off leads.
- Tests: `apps/desktop/tests/unit/cut-off-questions.spec.ts`, `apps/desktop/tests/core/cut-off-lead.spec.ts`.
