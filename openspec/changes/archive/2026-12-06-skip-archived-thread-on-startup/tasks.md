# Tasks

## 1. Tests first

- [x] 1.1 Create `apps/desktop/tests/unit/startup-selection.spec.ts` with the five unit tests named in the spec ("archived worktree thread resolves to the root project's New thread screen", "open saved thread is kept", "fallback skips archived threads", "fallback selects nothing when every thread is archived", "archived thread chosen on purpose is kept"), importing from `apps/desktop/electron/workspace/startup-selection.ts`. Confirm they fail before the module exists or before the behaviour is implemented.
- [x] 1.2 Add the test "reopens to the New thread screen when the saved thread is archived" to `apps/desktop/tests/core/reopen-state.spec.ts`, following the existing test in that file: create a named thread, close, set `archivedAt` on that session in `catalogs.json`, relaunch with the same user data dir, then assert the state and UI described in the spec scenario. Confirm it fails on the current code.

## 2. Implementation

- [x] 2.1 Create `apps/desktop/electron/workspace/startup-selection.ts`. Move `resolveSelectedSessionIdFromCatalog` there, exported, and make its fallback skip archived threads (return "" when none is open). Update `app-store.ts` to import it.
- [x] 2.2 Add the startup selection function described in design.md and apply it in `AppStore.initialize` after the first `refreshState` and before `restoredSessionRef` is computed.
- [x] 2.3 Run every scenario command in the spec and confirm each passes.

## 3. Checks

- [x] 3.1 Run `pnpm check`, `pnpm --filter @pi-gui/desktop run test:core:reopen-state` and `pnpm --filter @pi-gui/desktop run test:core:archive` and confirm they pass.
