## Why

The runtime view host in each runtime process keeps every extension view declaration it has ever seen in one map. Nothing removes entries from that map. So every old declaration and its `backend` closure stays in memory until the family process exits. The leak is small per reload, but it grows with every reload and every unregister in a long-lived thread family. This is TASK-242, a review note from PR #49.

## What Changes

- The runtime view host keeps declarations per generation, not in one global map.
- It releases a declaration when the thread's published list no longer has it (unregister).
- It releases all declarations of a generation when the same thread publishes under a new generation (reload), and when that generation is invalidated.
- Releasing a declaration also disposes the backend host built from it, with its connections.
- `views.activate` for a released declaration fails with the existing "Desktop view declaration is unknown" error.
- No change to main, to the wire protocol, or to `desktop-extension-bridge.ts`.
- `.gitignore` line `release-*/` also ignores this change folder, `openspec/changes/release-runtime-view-declarations/`. The rule becomes `/apps/desktop/release-*/`, where the release launch output is created. The user chose to fix this here instead of filing it.

## Capabilities

### New Capabilities

### Modified Capabilities

- `runtime-processes`: adds a requirement that the runtime releases extension view declarations it no longer needs.
- `repo-checks`: adds a requirement that generated release output is ignored only under `apps/desktop/`.

## Impact

- `packages/pi-sdk-driver/src/process/runtime-view-host.ts`
- New test `packages/pi-sdk-driver/test/runtime-view-host.test.mts`
- `.gitignore`
