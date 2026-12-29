## Why

The change `reopened-thread-keeps-model` stops a thread from losing its model when it is reopened. It does not bring back a thread that already replied on a model pi picked: pi reads a thread's model from its last reply, so after one such reply the picked model is the thread's saved model for good. On 2026-12-29, after a relaunch with that fix, 7 open threads were still on a model other than the one chosen for them, among them a Sonnet worker running on Opus.

The user asked for this investigation on 2026-12-29; no backlog task is linked.

## What Changes

- **The last recorded choice wins.** A reopened thread runs on the model of its last model change, not on the model of its last reply. When the two differ, the driver records the choice again, so the session file says the same.

Not changing: a thread with no recorded model change, and a thread whose chosen model no longer exists, behave as before.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `model-picker`: the requirement "A reopened thread keeps its model" gains the case of an earlier reply from another model.

## Impact

- `packages/pi-sdk-driver/src/session-supervisor.ts`: the reopen path.
- `packages/pi-sdk-driver/test/session-extension-provider-scope.test.mts`: one new test.
