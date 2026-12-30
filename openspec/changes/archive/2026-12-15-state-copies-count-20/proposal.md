## Why

The unit test "a whole-state copy shares the children and copies the rest" fails on jk. It expects 19 whole-state copies in the app store. jk has 20. Every branch that merges jk inherits a red unit test.

## What Changes

- The test expects 20 whole-state copies, not 19.
- The 20th copy stays. It is the "not macOS" early return of `setRemoteRelayUrl` in `apps/desktop/electron/application/app-store.ts`. It came from commit b256a7a4 (saved phones Settings work).
- No change to `app-store.ts`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `main-state-copies`: the whole-state copy scenario names the exact count of whole-state copies (20).

## Impact

- `apps/desktop/tests/unit/state-copies.spec.ts`: one number.
