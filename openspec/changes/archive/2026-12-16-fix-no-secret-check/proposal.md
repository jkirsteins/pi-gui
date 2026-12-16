## Why

The check "no APNs key, device token or bearer secret is committed" fails on the base branch `jk`. Its two hits are one known test value. A guard that always fails hides real committed secrets, and the iOS remote epic (TASK-360) handles an APNs key, device tokens and bearer secrets.

## What Changes

- Allow one known test value by its exact value, with a short reason: the Noise handshake test vector `PRE_NAME_FIRST_MESSAGE`. No folder is skipped.
- Move the scan into a small `findSecrets` function, so a test can feed planted files without writing to disk.
- Add a test that plants a PEM key, a long hex run and a `PUSH_BEARER` value and shows each is caught.
- Keep the existing rules and the `apps/relay/worker-configuration.d.ts` skip.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-foundation`: the "No secret is committed" scenario gains the exact-value allow-list, and a new scenario proves planted secrets are caught.

## Impact

- `scripts/remote-architecture-doc.test.mjs` only.
- Not changed: the protocol test vector, the archived OpenSpec files and the other remote checks.
