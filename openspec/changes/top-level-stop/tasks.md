# Tasks

Names, file paths and texts follow design.md "Decisions". Each scenario's check is the `Verified by` command in its spec.

## 1. Tests first

- [x] 1.1 Write `apps/desktop/tests/unit/thread-stop.spec.ts` with "sub-thread marks follow the top-level rule" (calls `subThreadKeys` and `isTopLevel`) and "a stop on a workflow thread covers its leads and their workers, and a sub-thread's stop is refused" (calls `stopTree` with a fake host that records `stopTop` and `stopBelow` calls). Each checks every item of its scenario's THEN. Verify both fail before section 2 exists.
- [x] 1.2 Add "a phone stop for a sub-thread is refused" to `apps/desktop/tests/unit/phone-commands.spec.ts`, with a snapshot that has one running session marked `subThread: true` and one running top-level session. Verify it fails.
- [x] 1.3 Write `apps/desktop/tests/core/thread-stop.spec.ts` with "a running sub-thread shows no Stop, ignores a stop request and still takes messages" and "stop on a top-level thread ends every run below it and sends no notice". Build the rig, held replies, `create_child_thread` chains, `tool` helper and request matching as `apps/desktop/tests/core/thread-pause.spec.ts` does. Count main's `cancelCurrentRun` requests with `slowMainIpc` and `readMainIpcCalls`, as `apps/desktop/tests/core/composer-responsive-actions.spec.ts` does. Open the question in C with a project extension tool that calls `ctx.ui.select`, like the `ask_user` tool that `apps/desktop/tests/core/question-card-toggle.spec.ts` registers. Verify both fail.

## 2. Main

- [x] 2.1 Add `subThreadKeys(topology)` to `apps/desktop/electron/thread-pause/pause-tree.ts`.
- [x] 2.2 Add `apps/desktop/electron/thread-pause/tree-stop.ts` with `TreeStopHost` and `stopTree`. Verify both unit tests in `thread-stop.spec.ts` pass.
- [x] 2.3 Add `readonly subThread?: true` to `SessionRecord` in `apps/desktop/contracts/desktop-state.ts`, and project it in app-store.ts in the pass that projects `pause` and `pauseAvailable`, keeping unchanged rows' identity.
- [x] 2.4 Rewrite `AppStore.cancelCurrentRun` to use `stopTree` with the host in design.md. Remove `cancelChildRunsForParent` from `app-store-orchestration.ts` and from the orchestration owner's interface.
- [x] 2.5 Refuse `stop` for a sub-thread in `handlePhoneCommand`. Verify "a phone stop for a sub-thread is refused" and the rest of `phone-commands.spec.ts` pass.

## 3. Window

- [x] 3.1 In `apps/desktop/src/features/conversation/composer-panel.tsx`, gate `primaryActionIsStop` and the `stop-while-preparing-task` button on `!selectedSession.subThread`. In `apps/desktop/src/features/conversation/hooks/use-session-composer.tsx`, make `stopCurrentRun` return when `selectedSession?.subThread`.
- [x] 3.2 Verify both scenarios in `apps/desktop/tests/core/thread-stop.spec.ts` pass.

## 4. Changed tests

- [x] 4.1 In `apps/desktop/tests/core/child-completion-notice.spec.ts`, change "a stopped worker run is reported as stopped" to stop the child with `piApp.setChildSupervisionLoop({ childThreadId, gate: "stop" })`, as design.md says. Verify it passes.
- [x] 4.2 In `apps/desktop/tests/core/thread-pause.spec.ts`, change "a crash during a pause keeps the queue and Resume delivers it once" to stop C with `stop_child_thread` from A, reason "test stop 4". Verify it passes.
- [x] 4.3 Verify these still pass: `apps/desktop/tests/core/turn-gate.spec.ts -g "stopping a parent drops its child's start waiting at the gate"`, `apps/desktop/tests/core/stop-child-thread.spec.ts`, `apps/desktop/tests/unit/thread-pause.spec.ts`, and the remaining tests of `apps/desktop/tests/core/child-completion-notice.spec.ts` and `apps/desktop/tests/core/thread-pause.spec.ts`.

## 5. Integration

- [x] 5.1 Run the repository baseline checks in `docs/ci-baseline.md` and verify they pass.
- [ ] 5.2 Verify on the real Electron app (the `verify-pi-gui` skill): a child thread that runs shows no Stop, and Stop on its top-level thread ends both runs with no "Run ended" row in the parent. Attach screenshots to the PR.
- [x] 5.3 Run `openspec validate top-level-stop --strict` and verify it passes.
