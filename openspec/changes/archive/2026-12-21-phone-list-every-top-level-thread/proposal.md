## Why

The phone's thread list drops top-level threads and later shows them again. The user saw "Implement epic TASK-360" vanish and come back with no action.

The cause is the desktop's projection. `projectThreads` in `apps/desktop/electron/remote/phone-projection.ts` sends only a 32768-byte slice of the list, newest first, capped at 100 rows. Projects take the first 16384 bytes. Hidden rows (workers, helpers, subtask leads) and empty projects use up most of the budget. On a copy of the user's real state, only 7 of 36 top-level threads reach the phone. A thread near the cut line comes back when it becomes recent again, or drops off when rows above it grow.

Part of the iOS companion epic TASK-360. There is no own backlog task: the user chose to continue without one.

## What Changes

- The projection keeps every unarchived row. It has no row cap and no byte budget for rows any more.
- Projects: the projects that own a row come first, then the other projects in sidebar order, while their JSON fits 16384 bytes. They are sent in sidebar order.
- A snapshot carries the projects that own a row and as many rows as fit in 32768 bytes. Visible needs-you or running rows go in first, then other visible rows, then hidden rows, each group newest first. The rows are sent in sidebar recency order.
- The rows that do not fit, the full project list and the row order follow at once in `state_change` messages whose `seq` and `base` both equal the snapshot's `seq`. Every message still fits 65519 bytes.
- A change that does not fit one message goes as such a snapshot with its follow-up changes.
- The protocol README says that a snapshot may be followed by changes on the same `seq`.

No protocol type changes. Phones already in use accept these messages: a change applies when its `base` equals the `seq` of the last applied push.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-remote-api`: the snapshot may be followed by changes on the same `seq`; the projection lists every row; projects that own a row come first; the list limit applies to one message, not to the list.
- `remote-client-core`: the core lists every row of a snapshot that is continued by changes on the same `seq`.

## Impact

- `apps/desktop/electron/remote/phone-projection.ts`: `projectThreads`, `snapshotMessage` (becomes `snapshotMessages`), `changeMessage`, `MAX_THREADS` removed.
- `apps/desktop/electron/remote/phone-view.ts`: sends every message of a push.
- `apps/desktop/tests/unit/phone-projection.spec.ts`: new tests and updates to two existing tests.
- `crates/pi-remote-core/tests/mirror.rs`: one new test.
- `crates/pi-remote-protocol/README.md`: one sentence.
- Not changed: what the phone hides or shows as pills, the list order and look, the desktop sidebar, the protocol types, and the iOS app.
