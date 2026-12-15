## Context

`copyStateSharingChildren(this.state)` makes a whole-state copy. The test counts these calls in `app-store.ts` so new copies are added on purpose only. jk has 20 calls. The test expects 19.

## Decisions

- Keep the 20th copy. `setRemoteRelayUrl` is a Settings IPC reply that must return `DesktopAppState`, like its sibling `setPhoneAccessEnabled`. It runs only off macOS and only when the user saves a relay URL. It is on no hot path.
- Change only the expected count in the test, from 19 to 20.

## Spikes

- `grep -c "copyStateSharingChildren(this.state)" apps/desktop/electron/application/app-store.ts` prints 20.
- In a scratch worktree of this branch, after `pnpm install --frozen-lockfile`, the scenario command fails: "Expected length: 19, Received length: 20".
- After changing 19 to 20, all 4 tests in `state-copies.spec.ts` pass.
- This worktree has no `node_modules`. The implementer runs `pnpm install --frozen-lockfile` at the repo root before the check.

## Review bar

The check proves the store makes exactly 20 whole-state copies and the other checks of the test still hold. It does not measure the runtime cost of the 20th copy. That is an accepted risk: the copy runs only off macOS on a user save.
