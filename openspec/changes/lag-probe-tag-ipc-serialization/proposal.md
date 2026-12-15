## Why

A real-use recording for TASK-281.39 showed most of main's stall time as "(untagged)". A native sample of main, taken while the user typed, put about 64% of main's busy time in V8 serialize and deserialize work. The lag probe tags none of it, because it runs outside every section. Without tags, the TASK-281.43 re-measure cannot say what blocks main. This change is backlog task TASK-281.41 (epic TASK-281).

The spikes in `design.md` found what that time is:

- About 18% of main's busy time is Electron encoding invoke replies. Electron encodes a reply after the handler's promise resolves, outside the `ipc:<channel>` section.
- About 45% is `structuredClone` in our own code. `copyStateSharingChildren` copies the full app state, and about 20 store methods return that copy after an `await`. The "26% decoding" in TASK-281.39 is the decode half of these clones. It is not decoding of incoming IPC messages.
- Decoding incoming messages from the renderer and from runtime processes is about 0% of main's busy time in real use. Electron does it in native code with no JS hook. This change does not tag it.

## What Changes

- Main times the encoding of each invoke reply as a section `ipc.encode:<channel>`. This also covers error replies. The renderer gets the same reply as before.
- Main times each full state copy in `copyStateSharingChildren` as a section `state.copy`. How and when the state is copied does not change.
- With the probe off, Electron's reply function is not replaced, and the state copy runs without timing.
- The lag report needs no change. It lists every tag by name.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lag-probe`: adds two main sections, `ipc.encode:<channel>` and `state.copy`.

## Impact

- `apps/desktop/electron/diagnostics/lag-probe-core.ts`: `wrapIpcRegistrar` also wraps the reply of each invoke.
- `apps/desktop/electron/application/app-store-utils.ts`: one section around the copy in `copyStateSharingChildren`.
- Tests: `apps/desktop/tests/core/lag-probe.spec.ts` (two new tests) and `apps/desktop/tests/unit/lag-probe.spec.ts` (one new test).
- `apps/desktop/README.md`, section "Measuring lag": one added sentence. It says main times invoke reply encoding as `ipc.encode:<channel>` and the full state copy as `state.copy`, and that incoming message decoding is not tagged because Electron gives no hook for it.
- No change to what IPC carries or how it works. TASK-281.40 owns that and runs in parallel.
