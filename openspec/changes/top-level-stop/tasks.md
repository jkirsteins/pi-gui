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

## Review fix round 1

Commit the edited delta spec `openspec/changes/top-level-stop/specs/thread-stop/spec.md` and design.md with these fixes. Write each new test first and see it fail before the fix.

- [x] R1.1 (finding 1, rule 2) Stop closes a workflow lead's questions.
  - In `apps/desktop/electron/conversation/app-store-composer.ts`, add to the `ComposerStore` interface, next to `closePendingQuestions`: `/** Stop's question close: every open question of the thread, a workflow lead's too. */ closeQuestionsForStop(sessionRef: SessionRef): Promise<void>;`. In `cancelCurrentRun` in the same file, replace `store.closePendingQuestions(sessionRef)` with `store.closeQuestionsForStop(sessionRef)`. Keep the abort-first order. Leave the other `closePendingQuestions` call (the composer reply path) unchanged.
  - In `apps/desktop/electron/application/app-store.ts`, where the composer store object sets `closePendingQuestions`, add `closeQuestionsForStop: (sessionRef) => this.cancelPendingDialogsForSession(sessionRef, { questions: true }),`.
  - Add `closeQuestionsForStop: async () => undefined,` to the fake composer stores in `apps/desktop/tests/unit/composer-submit-recovery.spec.ts`, `archived-thread-delivery.spec.ts`, `card-answer-race.spec.ts`, `transcript-source-identity.spec.ts` and `phone-commands.spec.ts`.
  - Test: in `apps/desktop/tests/core/epic-workflow.spec.ts`, add the setup option `storeTool?: boolean`. When set, write the project extension `pick-store.ts` with `writeProjectExtension` (before the commit, like `ask-cards.ts`). It registers the tool `pick_store` (no parameters) whose `execute` returns `{ content: [{ type: "text", text: String(await ctx.ui.select("Which store?", ["Disk", "Memory"])) }], details: {} }` and passes no signal and no timeout. In the setup's model script, when `options.storeTool` is set, answer a request whose last user message contains "Work on backlog task TASK-1.2" and that has no tool message with `{ tool: "pick_store", args: {} }`. Then write the test "stop on a workflow thread ends a lead that waits on a question": `setup({ storeTool: true })`, `approveWorkflow`, poll until `leadOf(state, "TASK-1.2")` exists and has the status `running`, select the workflow row and wait until `[data-question-card]` contains "Which store?". Then call `void globalThis.window.piApp.cancelCurrentRun()` through `s.window.evaluate` without awaiting the result (before the fix the call never returns). Expect the lead's status to be `idle` within 15 s, and expect `[data-question-card]` with text "Which store?" to have count 0. Close harness and server in `finally`. It fails before the fix because the lead stays `running`.

- [x] R1.2 (finding 2, rule 2) Stop drops the top's own waiting start.
  - In `AppStore.cancelCurrentRun` in `apps/desktop/electron/application/app-store.ts`, change the `stopTop` host function to `async (ref) => { this.turnGate.withdraw(sessionKey(ref)); await this.conversationOwner.cancelCurrentRun(ref); }`. Also remove the unused `void outcome;` and the `outcome` variable (`await stopTree(...)` alone).
  - Test: in `apps/desktop/tests/core/turn-gate.spec.ts`, add "stop on a top-level thread drops its own start waiting at the turn gate", built like "resume anyway starts a waiting thread at once". `startRig` with `{ settings: { cap: 1 } }`, a script that holds A's reply on "Ask A" with a deferred `releaseA`, and returns `{ text: "Unexpected B run" }` for any request whose messages hold "Hello B 3". Make threads A and B, `userSend(rig, a, "Ask A")`, poll A `running`, run `tool(rig, "send_message_to_thread", a, { thread_id: threadIdOf(b), message: "Hello B 3" })` and expect `details.status` `"waiting"` and `turnWaitOf(b)` `"slot"`. `select(rig, b)`, then `await rig.window.evaluate(() => globalThis.window.piApp?.cancelCurrentRun())`. Expect `turnWaitOf(b)` undefined. Then `releaseA.resolve()`, poll A `idle`, wait 3 s, and expect no request in `rig.server.requests` whose messages contain "Hello B 3". It fails before the fix because B still waits at the gate after the call.

- [x] R1.3 (finding 3, rule 2) The phone asks main whether a thread is a sub-thread.
  - In `apps/desktop/electron/remote/phone-commands.ts`, add to `PhoneCommandHost`: `/** True when main's thread links make this thread a sub-thread (not top-level). */ isSubThread(sessionRef: SessionRef): boolean;`. In the `stop` branch, replace `found.session.subThread` with `host.isSubThread(found.ref)`.
  - In `apps/desktop/electron/application/app-store.ts`, add the public method `isSubThread(sessionRef: SessionRef): boolean { return !isTopLevel(this.pauseTopology(), sessionRef); }` (import `isTopLevel` from `../thread-pause/pause-tree`). In `apps/desktop/electron/main.ts`, add `isSubThread: (sessionRef) => store.isSubThread(sessionRef),` to the phone `commands` object.
  - Add `isSubThread: () => false,` to every other `PhoneCommandHost` fake in `apps/desktop/tests/unit/phone-commands.spec.ts` (for example `fakeConversation`).
  - Test: change "a phone stop for a sub-thread is refused" in `phone-commands.spec.ts`. The snapshot's "sub" row has `status: "running"` and no `subThread` mark. The host has `isSubThread: (r) => r.sessionId === "sub"`. Keep the same expectations. It fails before the fix because the unmarked row lets the stop through with `ok: true`.

Refuted: none. The NOTE (abort-first order now also applies to plain Stop, `stop_child_thread` and stand-down) is recorded in design.md, "Review fix round 1 decisions". No code change.
