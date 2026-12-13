## Why

The Electron main process deep-copies the full list of orchestration child records with `structuredClone` in many places. On the user's real data there are 507 children, about 30 MB, mostly evidence. One copy of that list costs about 130 ms of main-thread time, and one state refresh makes several copies. This stalls the UI. Backlog task: TASK-281.5 (performance epic TASK-281).

The child records are already written immutably: every change builds new objects and a new list, and the types are `readonly`. So a copy can share the existing child objects safely.

## What Changes

- The orchestration state view that the main process gives the orchestration owner shares the children list instead of deep-copying it.
- Every whole-state copy in the app store (`snapshot()`, `getState()`, `applyView()`, the action methods that return the state, and the refresh path that does not emit) shares the children list. All other state fields keep their deep copy.
- Two small pure helpers in `apps/desktop/electron/application/app-store-utils.ts` build these copies, so the behaviour has unit tests.

Out of scope, by the user's decision: the `workspaces` copies in the orchestration state view and in `workspaceState()`, and copies of any other state field.

## Capabilities

### New Capabilities

- `main-state-copies`: how the main process copies its state without deep-copying the orchestration children.

### Modified Capabilities

None.

## Impact

- `apps/desktop/electron/application/app-store.ts`: the orchestration state view and 18 `structuredClone(this.state)` call sites.
- `apps/desktop/electron/application/app-store-utils.ts`: two new helpers.
- New unit test `apps/desktop/tests/unit/state-copies.spec.ts`.
- No change to IPC, the renderer, persistence or the orchestration owner.
