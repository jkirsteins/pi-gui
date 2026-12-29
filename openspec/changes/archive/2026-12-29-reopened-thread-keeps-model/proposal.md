## Why

After an app relaunch, threads came back on a model the user did not choose. Across the relaunch of 2026-12-29 12:06, 9 of 18 threads on `claude-bridge` continued on `anthropic/claude-opus-5-5`, among them two Sonnet workers. The thread's saved model did not change, so nothing recorded the switch.

The cause is the order of two things when a thread is reopened. The driver looks the thread's model up before the session's extensions have run their `session_start` handlers. pi-claude-bridge registers its provider at `session_start` in every copy but the first one of a process. The lookup then finds nothing, and pi picks a model it has credentials for. A new thread sets its model again after the extensions are bound; a reopened thread did not.

The switch costs money and quality: the thread's prompt cache is lost (a real thread read 143,016 tokens from cache before the switch and wrote 133,386 fresh on its first turn after it), a Sonnet thread is billed as Opus from then on, and a lead on the older model made a mistake its set model did not make in the same replay.

The user asked for this investigation on 2026-12-29; no backlog task is linked.

## What Changes

- **A reopened thread keeps its model.** After the extensions of a reopened thread are bound, the driver sets the thread's saved model if pi chose another one. A model that no longer exists keeps pi's pick, as before.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `model-picker`: a new requirement for the model of a reopened thread.

## Impact

- `packages/pi-sdk-driver/src/session-supervisor.ts`: the reopen path.
- `packages/pi-sdk-driver/test/session-extension-provider-scope.test.mts`: one new test.
