# Proposal

## Why

The spec says the desktop window's core holds row tokens for the open transcript. The app does not do that. For each update it makes the tokens new, uses them once and drops them. `DesktopClient` has a stored row list, but only tests fill it. So the spec and the shared tests describe a path that the app does not use.

## What Changes

- Remove the stored row list and its four functions from `DesktopClient` in `crates/pi-client-wasm`.
- The function that applies an update to the window's rows uses the shared `Transcript` directly. Its result stays the same.
- The desktop side of the shared test suite uses only the calls that the window uses.
- Correct the spec: the window keeps its own rows. The core decides whether an update fits and works out the merged row order.
- Remove two more unused parts: the effect `ResendTranscript`, with its `resend-transcript` type in `apps/desktop/contracts/client-core.ts`, and the function `DesktopClient::resend_requested()`. The flag `resend_requested` stays.
- The owner guard fails when `DesktopClient` holds a transcript store again.

What users see does not change on the desktop or the phone.

Out of scope: the phone core, `crates/pi-client-core/src/transcript.rs`, the behaviour of the window's TypeScript (only the one unused type member goes away), and a row list or token list kept in the desktop core.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `shared-client-core`: the requirement "The open transcript lives in the core on both surfaces" gets a correct name and text.

## Impact

- `crates/pi-client-wasm`: `src/client.rs`, one line in `src/lib.rs`, `tests/client_core.rs`, one line in `tests/draft_open.rs`. The functions that the window calls keep their names and types.
- `apps/desktop/contracts/client-core.ts`: one unused member of the type `DesktopEffect`.
- `scripts/check-client-core-owner.mjs` and its test.
- Backlog task TASK-473.27. The user chose this change instead of the token store that the task asks for.
