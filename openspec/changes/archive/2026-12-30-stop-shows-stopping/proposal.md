## Why

A run can take seconds to end after the user presses Stop. During that time the open thread still says "Working for 12s". The user cannot see that Stop was taken. On the phone it is worse: the desktop answers a stop before it does it, so Stop is live again at once, and a failed stop shows no error. This is backlog task TASK-473.22.

The user chose one shared "Stopping" state in the shared client core, shown by both apps, over a phone-only fix.

## What Changes

- Within 100 ms of Stop, the open thread says "Stopping..." instead of "Working...": in the desktop's transcript and thread header, and next to the phone's composer.
- Stop is disabled from the first tap until the thread no longer runs. A second tap sends nothing. The user can still type and send.
- When the thread no longer runs, "Stopping..." goes away. When the stop fails, it goes away, the error shows at the composer and Stop works again.
- The rule for "this thread is stopping" lives once, in `crates/pi-client-core`. The phone core and the window core both use it.
- The desktop answers a phone stop when the stop is done, with the real result. Today it always answers `ok` at once.

No new protocol message, no new field on the wire and no protocol version bump.

Not in this change: "Stopping" in the thread list or on sub-threads, a stop made on the other device, a force stop, how fast a run ends, and Stop for project scripts.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `shared-client-core`: the core holds each stop until its run ends. Stop is no longer in the list of actions that show nothing before the answer.
- `action-feedback`: the window says "Stopping..." where it said "Working...".
- `remote-client-core`: the composer view has `stopping`, and a waiting stop no longer blocks the composer.
- `desktop-remote-api`: a phone stop gets one true answer.
- `ios-app`: the composer shows "Stopping..." and a disabled Stop.

## Impact

- Rust: `crates/pi-client-core`, `crates/pi-client-wasm`, `crates/pi-remote-core`.
- Desktop: the composer hook and panel, the timeline's working line, `App.tsx`, `phone-commands.ts` and its wiring in `main.ts`.
- iOS: `ComposerBar.swift`.
