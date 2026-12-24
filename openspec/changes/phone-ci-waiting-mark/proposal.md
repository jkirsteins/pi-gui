## Why

The desktop sidebar shows a pulsing dashed ring when a task lead in the Merge stage waits on CI checks (PR #229). The iOS thread list does not show it. So from the phone the user cannot tell that a task is just waiting on CI.

## What Changes

- The desktop sends, on each thread summary, where a CI wait mark comes from: the thread itself or threads under it. It sends this only when the desktop sidebar shows the CI mark for that row, so the priority stays the desktop's.
- The protocol's `ThreadSummary` gets an optional `ci_waiting` field: `own` or `rolled_up`. It is left out when there is no CI mark. Older phones ignore it.
- The phone core turns the field into two new row marks, after its existing higher marks.
- The iOS row draws an 11 pt dashed ring that pulses, in the running colour, or muted for the rolled-up case. VoiceOver reads "Waiting for CI checks" or "Waiting for CI checks in subthreads". The stage badge still reads "Merge".
- The demo gets one row of each kind.

Not changing: the desktop's CI mark rules and look, and the task pills on the phone (the desktop pills draw no CI mark either).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-remote-api`: thread summaries carry `ci_waiting`.
- `remote-protocol`: `ThreadSummary` has the optional `ci_waiting` field.
- `remote-client-core`: thread rows get the CI marks.
- `ios-app`: thread rows draw the CI ring with its VoiceOver labels.

## Impact

- `apps/desktop/electron/remote/phone-projection.ts` (`projectThreads`) and its unit spec.
- `crates/pi-remote-protocol/src/envelope.rs`, the generated TypeScript and Swift types, the protocol tests.
- `crates/pi-remote-core/src/mirror.rs` (`indicator`), `view.rs` (`ThreadIndicatorView`), `demo.rs`, and tests that build a `ThreadSummary`.
- `apps/ios/Pi/Views/ThreadRowView.swift`, `TaskPillRow.swift`, and a new UI test.
- The desktop needs a rebuild and restart to send the field. The phone needs a new TestFlight build, which Xcode Cloud makes on every push to `jk`.
