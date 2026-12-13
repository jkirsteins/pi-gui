## Context

This change is written against the worktree base at c28aa7a4. Line numbers below are from that commit.

The app store in `apps/desktop/electron/application/app-store.ts` deep-copies the orchestration children in two kinds of places:

- The `orchestrationState` host callback given to `createOrchestrationOwner` (line 848): `orchestrationChildren: structuredClone(this.state.orchestrationChildren)`. The orchestration owner calls it from about 20 places.
- 18 whole-state copies `structuredClone(this.state)`: `getState()` (1025), `snapshot()` (1074), `applyView()` (1079), the action returns at 1498, 1521, 1552, 1762, 2032, 2038, 2044, 2104, 2119, 2135, 2228, 2243, 2261, 2279, and the non-emitting refresh at 3765.

`emit()` and `projectStateForView()` already dropped their deep copies, on the argument that state is written immutably.

## Decisions

### Technique: share the children, deep-copy the rest

- Add two pure functions to `apps/desktop/electron/application/app-store-utils.ts`:
  - `orchestrationStateView(state: DesktopAppState)` returns `{ selectedWorkspaceId: state.selectedWorkspaceId, selectedSessionId: state.selectedSessionId, workspaces: structuredClone(state.workspaces), orchestrationChildren: state.orchestrationChildren }`. The `workspaces` copy stays, because the user kept it out of scope.
  - `copyStateSharingChildren(state: DesktopAppState): DesktopAppState` takes `orchestrationChildren` out with a rest spread, deep-copies the rest with `structuredClone`, and puts the same children array back.
- In `app-store.ts`, the `orchestrationState` callback becomes `orchestrationState: () => orchestrationStateView(this.state)`, and all 18 `structuredClone(this.state)` calls become `copyStateSharingChildren(this.state)`.
- Why not drop the whole-state clone, as `emit()` did: the user scoped this change to the children. Dropping the clone would also stop copying every other field.
- Why helpers and not inline code: the unit test lane cannot load `app-store.ts` (see spikes), so the logic must live in a module the tests can import. `app-store-utils.ts` already loads in the unit lane (`tests/unit/workspace-records.spec.ts` imports it).

### Tests

- One new file, `apps/desktop/tests/unit/state-copies.spec.ts`, with 3 tests, one per scenario.
- The helper tests call the functions directly on a state built from `createEmptyDesktopAppState()`.
- The wiring part of scenarios 1 and 3 reads `app-store.ts` as text, like `tests/unit/remaining-action-calls.spec.ts` reads source files. It asserts:
  - scenario 1: the source matches `/orchestrationState:\s*\(\)\s*=>\s*orchestrationStateView\(this\.state\)/` and does not contain `structuredClone(this.state.orchestrationChildren)`.
  - scenario 3: the source does not match `/structuredClone\(\s*this\.state\s*\)/` and contains `copyStateSharingChildren(this.state)`.
- The timing test builds 270 children with 20 evidence records each, about 2.7 KB of text per record, about 15 MB in total. It first asserts that `JSON.stringify(children).length` is at least 14,000,000. Then it times `orchestrationStateView(state)` 7 times with `performance.now()` and asserts the median is under 2 ms. The state has no workspaces, so the time measured is the children part only.

### Why the timing check is not flaky

- On this machine, a median over 7 runs gave: deep copy of the 15 MB fixture 12.8 ms, shared view 0.003 ms, clone-without-children 0.002 ms. The bound of 2 ms is about 600 times the shared cost. A slower CI runner makes the deep copy slower too, so a regression still fails.

## Spikes and checks

- **Unit lane cannot load `app-store.ts`.** A scratch spec that imported `DesktopAppStore` and ran under `apps/desktop/playwright.config.ts` failed at import: the `@pi-gui/pi-sdk-driver` root module (`bundled-claude-bridge.ts`) throws "exports is not defined in ES module scope" under the test transform. The scratch file was deleted after the run. So the tests use helpers and a source check.
- **Timing.** A Node script outside the worktree gave the numbers above.
- **Mutation safety of the orchestration owner.** I read every `orchestrationState()` call in `apps/desktop/electron/orchestration/app-store-orchestration.ts` (lines 382, 432, 549, 585, 631, 1100, 1131, 1180, 1608, 1807, 1908, 2102, 2344, 2783). Each one only reads (`find`, `filter`, `some`) or builds new objects with spreads and `map` before `replaceOrchestrationChildren`. A search for in-place writes (`sort`, `reverse`, `splice`, `push`, `Object.assign`, `delete`, field assignment) in `electron/orchestration/` found them only on local arrays the code created itself (lines 762, 1198, 1257 on a `flatMap` result, 2163, 2447, 2520, 2664, 2868). `projectOrchestrationChild` returns `child` itself or a new object built with `...child`.
- **Mutation safety in the app store.** `replaceOrchestrationChildren` stores a new array (`[...children]`). `mergeOrchestrationChildren` sorts a new spread array. `toPersistedOrchestrationChildren` builds new records with `flatMap`.
- **Mutation safety of state copy consumers.** `snapshot()` callers in `main.ts` (316, 527, 545, 1341, 1346, 1471) read `workspaces` or theme fields. `windows/window-owner.ts` passes snapshots to `projectStateForView` and `stateForPush`, which replaces the children with an empty array before a push. `getState()` and action returns go to IPC handlers or `runStateAction`, and Electron structured-clones IPC payloads itself. No consumer writes to `orchestrationChildren`.
- **Type protection.** `OrchestrationChildThread` and `DesktopAppState.orchestrationChildren` are `readonly` in `apps/desktop/contracts/desktop-state.ts`, so `pnpm typecheck` rejects an in-place write in new code.

## Review bar

- The checks prove: the orchestration state view and the whole-state copy share the children array and child objects; the whole-state copy still deep-copies the other fields (shown for `workspaces`); building the view with 270 real-size children takes under 2 ms; and the app store source uses the two helpers and has no deep copy of the children or of the whole state left.
- The checks leave out, as accepted risk: the wiring is proven by reading the source, not by running a real `DesktopAppStore`; the end-to-end main-thread time of a full refresh is not measured; and no test proves that future code never mutates a shared child in place (the `readonly` types and code review guard that).

## Left out

- A test that a later `replaceOrchestrationChildren` does not change an earlier snapshot. The unit lane cannot run the store, so such a test would only check a test-written update, not product code. The `readonly` types guard this instead.
- The `workspaces` copies and copies of other state fields: out of scope by the user's decision.
