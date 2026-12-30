## Why

`pinSessionPatch` reads the wall clock each time its patch is applied. The patch is re-applied to every newer snapshot while the pin action is pending. So the provisional `pinnedAt` drifts between snapshots.

## What Changes

- `pinSessionPatch` captures the fallback `pinnedAt` once, when the patch is created.
- An existing `pinnedAt` still wins. Unpinning still clears it. Pinned order is unchanged.

## Capabilities

### Modified Capabilities

- `action-feedback`: the optimistic pin patch gives the same result on every snapshot.

## Impact

- `apps/desktop/src/app/actions/state-patches.ts`
- New test `apps/desktop/tests/unit/state-patches.spec.ts`
