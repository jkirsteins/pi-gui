# Tasks

Start only after TASK-214 (change `shared-mcp-servers`) is merged: task 4.2 and the shared MCP scenario use its hub, test server fixture and test hooks.

## 1. Protocol, host and client (no behaviour change yet)

- [x] 1.1 Write `packages/pi-sdk-driver/test/runtime-process.test.mts` first. Name each test exactly as in `specs/runtime-processes/spec.md`. Its fixture host entry runs the host under plain Node `child_process.fork`, with a fake driver or a scripted pi session. Verify the tests fail.
- [x] 1.2 Add `packages/pi-sdk-driver/src/process/protocol.ts`:
  - message types;
  - `PROTOCOL_VERSION`;
  - `WireError` encode and decode, keeping `name`, `message`, `code` and `details`;
  - the `RuntimePort` interface with a Node `fork` adapter.
    Verify with `pnpm --filter @pi-gui/pi-sdk-driver typecheck`.
- [x] 1.3 Add `src/process/runtime-host.ts`. It wraps a `PiSdkDriver` and:
  - dispatches requests;
  - posts events with per-process sequence numbers and waits for each `eventAck`;
  - makes runtime->main calls with `cancel` on abort;
  - answers pings;
  - applies `config` before requests;
  - on `shutdown`, closes sessions and exits 0.
    Verify the ordering, backpressure, isolation and cancel tests pass.
- [x] 1.4 Add `src/process/runtime-client.ts`: main's side of one process.
  - Pending request table, rejected with `RuntimeExitedError` on exit.
  - A per-session event queue that acks after listeners finish.
  - Host call handlers with `AbortController`s.
  - Handshake version check.
  - A ping/pong hook for the heartbeat.
  - Export it from the package index.
    Verify the exit, error-code and version tests pass.
- [x] 1.5 Add `RemoteCatalogStorage`, which implements `SessionFileCatalogStorage` over `catalog.*` calls. Add the `PI_GUI_PROCESS_ROLE=runtime` write refusal to `JsonCatalogStore`, with the test "a catalog store refuses to write inside a runtime process" in `packages/catalogs/test/json-catalog-store.test.mts`. Verify both catalog scenarios' commands pass.
- [x] 1.6 Split the desktop view host: a runtime-side host next to `desktop-extension-bridge.ts` keeps declarations with `backend`, activates facet hosts and owns Chord server connections. `views.changed` declarations go out without `backend` and with a `declarationId`. Verify with a test in `runtime-process.test.mts` that a declaration crosses without its function and a connection round-trips a message, plus the existing `desktop-extension-bridge.test.mts`.

## 2. Runtime process entry and built-ins

- [x] 2.1 Add `apps/desktop/electron/runtime/runtime-entry.ts`. It reads the static config, builds the driver with `RemoteCatalogStorage` and the pushed config, builds the built-ins, and starts the host on `process.parentPort`. Honour `PI_APP_TEST_RUNTIME_START_GATE` only under `PI_APP_TEST_MODE`, and check it at every start, restarts included. Add it as a second input in `electron.vite.config.mjs`. Write `apps/desktop/tests/unit/runtime-entry.spec.ts` with "the runtime builds pi-gui's built-ins from its configuration" and "the runtime start gate is ignored outside test mode". Verify both pass and `pnpm --dir apps/desktop build` emits `out/main/runtime.js`.
- [x] 2.2 Make the orchestration and scheduled-task bridges protocol-backed in the runtime: send `{ cwd, sessionId }` and the raw schedule fields instead of `resolveSchedule`. In main, add host handlers that resolve the thread with `findSessionRefByCwdAndSessionId` and apply `parseRepeatSchedule(mergeScheduleFields(...))`. Write `apps/desktop/tests/unit/runtime-bridges.spec.ts`, which joins the runtime-side bridges to main's handlers through an in-memory channel, with "every orchestration and scheduled-task call reaches main's handler for the calling thread" and "a schedule update from a runtime keeps the fields the tool did not change". Verify both pass and `apps/desktop/tests/core/orchestration-runtime-tools.spec.ts` and `scheduled-task-runtime-tools.spec.ts` still pass.

## 3. Family router, lifetime and recovery in main

- [x] 3.1 Write `apps/desktop/tests/unit/runtime-families.spec.ts` first, with a fake spawner and injected clock, and every unit test named in the specs. Verify the tests fail.
- [x] 3.2 Add `apps/desktop/electron/runtime/runtime-families.ts` with family routing:
  - parent passed at child creation, plus pending links;
  - root walk over `orchestrationChildren`;
  - fresh process for a new standalone thread;
  - fork in the source process, then hand-off.
    Verify the routing and fork unit tests pass.
- [x] 3.3 Add process lifetime:
  - spawn with `utilityProcess.fork`, `stdio: "pipe"` with prefixed log forwarding, and `PI_GUI_PROCESS_ROLE=runtime`;
  - in-use tracking, the 60 s grace period with the `PI_APP_RUNTIME_IDLE_GRACE_MS` override, and `shutdown` on idle and on quit;
  - kill after the quit budget.
    Verify the lifetime and expected-exit unit tests pass.
- [x] 3.4 Add the heartbeat (500 ms ping, busy after 1 s unanswered) and the state machine (`starting`, `ready`, `busy`, `restarting`, `crashLoop`) per family. Verify the busy and starting unit tests pass.
- [x] 3.5 Add crash recovery, in this order:
  - reject pending requests;
  - close dialogs;
  - mark running threads;
  - restart, re-watch and reopen;
  - append the `pi-gui:runtime-interrupted` thread note;
  - re-apply queued messages;
  - the consecutive-crash guard that a completed turn or Restart resets.
    Verify the recovery and guard unit tests pass.
- [x] 3.6 Add the user-requested restart (Restart pi) for a busy family:
  - record the process instance as ended by the user;
  - kill it with `SIGKILL`;
  - recover through the crash path without counting it toward the guard or resetting the count;
  - ignore the request for a family that is not busy.
    Verify the unit tests "a user restart kills only its family and recovers it like a crash", "a user restart does not count toward the crash-loop guard" and "a restart request for a family that is not busy does nothing" pass.
- [x] 3.7 Add the workspace runtime: a single process that starts on demand and hosts `RuntimeSupervisor` and the workspace-level `SessionSupervisor` operations, is never stopped for being idle, and has the same crash restart and guard with no thread status. Verify the unit tests "workspace-level requests go to the workspace runtime and catalog lists stay in main" and "a crashed workspace runtime restarts and its waiting requests are rejected" pass, and `apps/desktop/tests/core/skills-settings.spec.ts`, `mcp-settings.spec.ts` and `provider-settings.spec.ts` pass.

## 4. Switch main over

- [x] 4.1 Replace `PiSdkDriver` in `DesktopAppStore` with the router:
  - `this.driver.runtimeSupervisor.*` goes to the workspace runtime;
  - `listMcpServers` becomes async;
  - `builtinExtensionName` is computed from main's built-in names;
  - `listWorkspaces` and `listSessions` are answered from main's catalog store;
  - title and icon generation stay in main;
  - main pushes the config (disabled built-ins, bundled MCP servers, flags per session) when it changes.
    Verify `pnpm typecheck` and `pnpm lint` pass.
- [x] 4.2 In `main.ts`, build the static runtime config instead of built-in factories. Turn `onTurnCaptureBoundary`, `openUrl`, `muteNotifications` and TASK-214's `sharedMcpServer` option (as `mcpHub.server`, which returns the full address with the token in its headers, and rejects a refusal) into host handlers, and push the hub-lost signal as the config field `sharedMcpLostGeneration` (design section 14). Expose the test hooks `runtimeProcesses()`, `signInUrlsOpened()` and `notificationsMuted(sessionId)` under `PI_APP_TEST_MODE` only. Verify `apps/desktop/tests/core/smoke.spec.ts` passes, and the existing scenarios "a child thread reads its parent session id, also after a restart" and "switching a bundled server off hides it from threads and the badge" pass with their commands from `specs/runtime-processes/spec.md`.
- [x] 4.3 Make `DesktopExtensionViewOwner` relay to runtime backends: it keeps asset checks, frames, connections, host actions and the activation timeout. Add the test "a view whose runtime never activates its backend fails with a timeout" to `apps/desktop/tests/unit/extension-view-owner.spec.ts`. Verify that file and `apps/desktop/tests/core/extension-dock.spec.ts` pass.
- [x] 4.4 Update the four core specs that patch `PiSdkDriver.prototype` to patch the exported `RuntimeClient` instead: `stop-running-prompt`, `scheduled-tasks`, `extension-draft-actions` and `transcript-annotations`. Verify those four files pass.
- [x] 4.5 Update `apps/desktop/tests/core/session-lease.spec.ts` to the test "a thread's lease is held by its runtime process and blocks a second pi-gui", which asserts the holder is the runtime pid and not main's. Verify its scenario command passes.

## 5. Runtime status in the window

- [x] 5.1 Add `runtimeStatus` to `SessionRecord` in `apps/desktop/contracts/desktop-state.ts` and project it per family in main. Verify `apps/desktop/tests/unit/desktop-app-state.spec.ts` passes.
- [x] 5.2 Add the thread-view status line (`role="status"`): "Starting pi...", "Restarting pi...", "pi is busy" with a Restart pi button, and "The pi runtime keeps crashing" with a Restart button. Both buttons use a new restart IPC that takes the thread's ref, and main restarts that thread's family. Put the copy in every catalog under `apps/desktop/src/i18n/messages`. Verify `apps/desktop/tests/unit/i18n.spec.ts`, `pnpm check:architecture` and the IPC validation unit test pass.

## 6. Real-surface proof

- [x] 6.1 Add the core test fixture extension:
  - tools `report_pid`, `spin_until_released`, `crash_runtime` and `pick_color`;
  - tools that set and read an environment variable, report `PATH`, write a marker with `console.log`, and emit the notifications-muted event;
  - a `session_start` abort while the crash file exists, and a `session_shutdown` record;
  - a load-time pid record;
  - a registered model provider;
  - a desktop view whose backend reports `process.pid` and a random instance id, and whose frame can prepare a task draft.
    The spec also drives the start gate file around crashes and Restart pi, to observe "Restarting pi...". Write `apps/desktop/tests/core/runtime-process.spec.ts` with every core test named in the specs, using the scripted OpenAI server. The sign-in scenario uses `tests/helpers/oauth-mcp-server.ts`. The shared MCP scenario uses TASK-214's `tests/helpers/pid-mcp-server.mjs` as an app-wide test-mode bundled server, and its `mcpServers()` hook. Verify each scenario's command passes.
- [x] 6.2 Add `apps/desktop/tests/production/packaged-runtime-process.spec.ts` and the script `test:prod:packaged-runtime` in `apps/desktop/package.json`. Make sure the packaged runtime entry loads from `app.asar`, and check `verify:packaged-runtime-deps` still passes. Verify `pnpm --dir apps/desktop run test:prod:packaged-runtime` passes.
- [x] 6.3 Update `docs/architecture.md`:
  - execution path;
  - owner table: a runtime process row, and the view owner now relays;
  - persistent data: main is the only catalog writer;
  - extension view boundary: backends in the runtime;
  - current placement: `electron/runtime/`.
    Check that `docs/ci-baseline.md` needs no change. Verify `pnpm format:check` passes.

## 7. Simplify the process lifecycle (review of PR #49)

This group replaces parts of tasks 3.3, 3.5, 3.6, 5.1 and 6.1. The plan is mostly deletion. Design: sections 8, 9, 10 and 15. Each task ends with its checks; commit and push after each.

- [x] 7.1 **Tests first.** Change the tests to the new specs before the code, and confirm the new and changed ones fail.
  - `apps/desktop/tests/unit/runtime-families.spec.ts`:
    - **Delete:**
      - "a family process is kept while a thread is in use and stopped after the grace period";
      - "a crash reopens the family's sessions and ends running turns as interrupted without re-running them";
      - "a restarting process shows restarting to the whole family until it is ready";
      - "recovery re-applies the queue main held before the crash, after the new process reports an empty one";
      - "an extension view published while a family recovers is activated in the new process";
      - "a new process that blocks while its sessions reopen shows busy and can be restarted";
      - "a new process with another protocol version during recovery fails the waiting request, and the next request resumes the recovery";
      - "across two crashes the interrupted note is saved once per running thread".
    - **Add:**
      - "a family's process stops only when its last unarchived thread is archived";
      - "a crash ends the family's work and starts no process until the family is used again";
      - "the interrupted note is saved once, before the thread's first request in a new process".
    - **Rename and rewrite:**
      - "a user restart kills only its family and recovers it like a crash" becomes "a user restart kills only its family and ends its work like a crash";
      - "three crashes in a row with no completed turn stop automatic restarts" becomes "three crashes in a row with no completed turn refuse further starts until Restart".
    - **Rewrite to the new wording:**
      - "workspace-level requests go to the workspace runtime and catalog lists stay in main" (no grace period);
      - "a user restart does not count toward the crash-loop guard";
      - "a completed turn resets the crash count";
      - "an exit main asked for is not a crash";
      - "a process group whose leader exited is ended when its family stops or crashes", which becomes "... when its family crashes". On a clean stop, main must signal nothing.
    - **Keep:** every other test in the file.
  - `apps/desktop/tests/core/runtime-process.spec.ts`:
    - **Delete:**
      - "a family process exits when its threads are no longer in use and starts again when one is opened";
      - "a message queued before a crash is still queued or sent after recovery";
      - "a background process a shell command left behind ends when its family stops", which the archive test replaces;
      - the `PI_APP_RUNTIME_IDLE_GRACE_MS` entries in `setUp`.
    - **Add:**
      - "archiving a task ends its family's process and the processes its commands started";
      - "queued messages go back to the composer after a crash and are not sent";
      - "the window opens and quit works while pi has not started".
    - **Rename and rewrite:** "a runtime crash restarts the family and marks the running turn interrupted" becomes "a runtime crash stops the family until its next use and the running turn ends".
    - **Rewrite to the new wording:**
      - "after a crash the family shows Restarting pi until its new process is ready";
      - "the interrupted notice is saved in the thread and reaches the model" (exactly once);
      - "Restart pi ends a blocked family's process and recovers it";
      - "after Restart pi the family shows Restarting pi until its new process is ready";
      - "a family that keeps crashing stops restarting and offers Restart";
      - "quitting the app ends every runtime process" (with a background child in each family).
    - **Keep:**
      - "an extension view opens in a thread whose family recovered from a crash", now using the next use instead of recovery;
      - "a crash ends the shell commands its family's process started";
      - "a background process a shell command left behind ends when its family crashes".
- [x] 7.2 **Delete the idle stop.**
  - In `apps/desktop/electron/runtime/runtime-families.ts`, delete:
    - `RuntimeRouterOptions.idleGraceMs`;
    - `RouterThreads.isInUse`;
    - `Family.inFlight` and `Family.idleTimer`;
    - `usageChanged`, `familyInUse`, `cancelIdle`, `evaluateIdle`;
    - the `evaluateIdle` call in `setState`;
    - the `inFlight` and `usageChanged` lines in `run`.
  - In `apps/desktop/electron/runtime/runtime-config.ts`, delete `IDLE_GRACE_ENV`.
  - In `apps/desktop/electron/main.ts`, delete `idleGraceOverride`, `idleGraceMs` and `isSessionShown`.
  - In `apps/desktop/electron/application/app-store.ts`, delete:
    - `idleGraceMs`;
    - the `isSessionShown` option;
    - `threads.isInUse`;
    - `this.runtimeRouter.usageChanged()` in `emit`.

  Verify `pnpm typecheck`.

- [x] 7.3 **Stop a family when its task is archived.**
  - Add `RuntimeRouter.stopFamily(ref)`. It marks the instance expected and sends `shutdown` once. If the process has not exited within `STOP_BUDGET_MS` (5 s, on the router clock), it kills it and ends its reported groups (`endChildGroups`).
  - Add the router option `hasUnarchivedThread(familyKey): Promise<boolean>`, which reads main's catalog.
  - In `RuntimeDriver.archiveSession` and `archiveSessionIfIdle`, after the request resolves, call `router.stopFamily(ref)` when `hasUnarchivedThread` is false.
  - In `handleExit`, an expected clean exit ends no groups from main.
  - In `apps/desktop/electron/runtime/child-tracking.ts`, keep the reported group ids in a set and export `endTrackedChildGroups()`. It sends `SIGKILL` to each group and ignores `ESRCH`.
  - In `runtime-entry.ts`, `onShutdown` calls `endTrackedChildGroups()` before `process.exit(0)`.

  Verify the unit test "a family's process stops only when its last unarchived thread is archived" and the core test "archiving a task ends its family's process and the processes its commands started".

- [x] 7.4 **Replace recovery with lazy restart.**
  - In `runtime-families.ts`, delete:
    - `interface Held`;
    - `Family.held`, `Family.crashed` (the guard keeps only `crashCount` and the state) and `Family.recoveringInstance`;
    - `recover`, `processOf`, and `isCurrent` where unused;
    - the `resume` branch and the `recoveringInstance` checks in `ensureProcess`;
    - the `recoveringInstance` branches in the heartbeat and in `handlePong`;
    - the `Held` building in `handleExit`;
    - `RouterThreads.queuedMessages`, `closeQuestions` and `markNotRunning` (main does these in `onProcessLost`).
  - Replace the state `restarting` with `crashed`, plus the flags `afterCrash` (the next start shows "Restarting pi...") and `unexpected` (`statusOf` returns `stoppedUnexpectedly` only after an unexpected exit, not after Restart pi).
  - `handleExit` for an unexpected or user-ended exit:
    - puts the instance's running threads (`threads.isRunning`) into `family.interrupted`;
    - calls `onProcessLost(refs, { cause: "crash" | "user" })`;
    - counts a crash (not for `user`);
    - sets `crashed` or `crashLoop`;
    - keeps `childrenEnding`.
  - `ensureProcess` in `crashed`: await `childrenEnding`, re-check `quitting` and `crashLoop`, then start with `afterCrash`.
  - `run`: for a `ref` in `family.interrupted`, delete it from the set, then send `appendThreadNote(ref, INTERRUPTED_NOTE)`, then the request. A failing note is logged and not retried.
  - `restart`:
    - in `busy`, mark `endedByUser` and send `SIGKILL`;
    - in `crashLoop`, reset `crashCount` and set `stopped`;
    - otherwise do nothing.

  Verify the recovery and guard unit tests in `specs/runtime-recovery/spec.md`.

- [x] 7.5 **Main's side of a lost family**, in `app-store.ts` `onProcessLost(refs, { cause })`:
  - for `stop`, unsubscribe as today;
  - for `crash` and `user`:
    - `dropQuestionsOfExitedRuntime(refs)`;
    - `markSessionInterrupted` for each running thread;
    - a new `moveQueuedMessagesToDraft(ref)` for each thread with queued messages. It builds the draft text from the current draft and the queued texts in order, joined by a blank line with empty parts skipped. It calls `setComposerDraftForSession(ref, text, "queued-message-edit")`, appends the queued messages' attachments to `composerAttachmentsBySession`, and empties the queue through the conversation owner.

  Delete `markSessionInterrupted`'s `queuedMessages` field, because the queue is now empty. Verify the core tests "queued messages go back to the composer after a crash and are not sent" and "a runtime crash stops the family until its next use and the running turn ends".

- [x] 7.6 **Quit.**
  - `shutdownAll` sets `quitting`, kills every instance that is not ready at once, and gives the ready ones the clean stop within the budget.
  - After the budget, it kills the rest and ends their reported groups.
  - It awaits every family's `childrenEnding`.
  - The `will-quit` path in `main.ts` must not await `store.initialize()` or a runtime.

  Verify the unit test "an exit main asked for is not a crash" and the core test "quitting the app ends every runtime process".

- [x] 7.7 **The window never waits for pi.**
  - In `app-store.ts` `initializeInternal`, take `syncStartupWorkspace` out of the awaited path. Run it in the background after `initialize()` resolves, and refresh the state when it finishes. The first state comes from main's catalog.
  - Make sure no other awaited step of `initialize()` calls the router.
  - Add `DesktopAppState.workspaceRuntimeStatus` (`"starting" | "restarting"`), projected from the workspace runtime.
  - Settings shows "Starting pi..." at the top while it is set.

  Verify the core test "the window opens and quit works while pi has not started" and `apps/desktop/tests/core/app-lifecycle.spec.ts`.

- [x] 7.8 **Status texts.**
  - Add `stoppedUnexpectedly` to `RuntimeStatus` in `apps/desktop/contracts/desktop-state.ts`.
  - Add the text "pi stopped unexpectedly" to the thread-view status line and to every message catalog.
  - "Restarting pi..." is now `starting` with `afterCrash`.

  Verify `apps/desktop/tests/unit/i18n.spec.ts`, `apps/desktop/tests/unit/desktop-app-state.spec.ts` and `pnpm check:architecture`.

- [x] 7.9 **Docs and size.**
  - Update `docs/architecture.md`: lifetime, crash handling, launch.
  - Run `git diff --stat origin/jk -- apps/desktop/electron/runtime packages/pi-sdk-driver/src/process`, and state the lines removed against `bf84bb6c` in the pull request.

  Verify `pnpm format:check`.

## 8. Integration

- [x] 8.1 Run `pnpm check` and the full core suite `pnpm --dir apps/desktop run test:e2e:core`. Fix every failure. Then run every scenario command of this change once more and confirm each exits 0.
- [ ] 8.2 Run the desktop flows from `.agents/skills/verify-pi-gui/SKILL.md` on the real Electron surface with a real provider:
  - send, stream, threads, tools, stop, drafts and restart;
  - a thread with a slow-loading extension installed, to see "Starting pi..." and "pi is busy" in practice;
  - a crash with queued messages: they appear in the composer and nothing is sent;
  - archiving a task: its family's runtime process and its children are gone;
  - several threads in two families of one project with the lifecycle on: count the runtime processes and the `backlog mcp start` and `chrome-devtools-mcp` processes under the app (one backlog server for the project, as TASK-214 promises), and check that the Dock shows only pi-gui.
    Record what was run and the result in the pull request.

## Review fix round 3

Plan: design.md, "Review fix round 3". Start only after the user has approved the spec changes listed there. Write each test change first and confirm it fails, then make the fix.

- [ ] R3.1 **Fix A** (findings 1, 2):
  - delete `ensureSubscriptionsForSessions` and its call in `refreshState`;
  - add `markCatalogIdle(refs)`, called in `initializeInternal` before the first refresh for every catalog row with status `running`, and in `onProcessLost` for `crash` or `user`, for the refs that were running.

  Test: the changed core tests "the window opens and quit works while pi has not started" (a saved row with status `running`, written into `catalogs.json` while the app is closed) and "a runtime crash stops the family until its next use and the running turn ends" (after the crash, select B and send, then start a new thread; A's family still has no process and A is not running).

- [ ] R3.2 **Fix B** (finding 3): add `Instance.noteSaves` and `saveNote(family, instance, ref)`. `run` awaits it before a request for an interrupted thread. The marker is cleared only on success, kept on `RuntimeExitedError` (the request then rejects), and cleared with a log line on any other error. Test: the changed unit test "the interrupted note is saved once, before the thread's first request in a new process":
  - two concurrent requests while the note append is held;
  - a process that exits before answering the note;
  - a process that saves the note and crashes;
  - a fourth process that gets no note.
- [ ] R3.3 **Fix C** (finding 4): `moveQueuedMessagesToDraft` calls `persistComposerAttachments(key, next)` with `.catch(log)`. Test: the changed core test "queued messages go back to the composer after a crash and are not sent". The queued "second" carries a PNG, and after the composer checks, the app quits and launches with the same user data and still shows the image in A's composer.
- [ ] R3.4 **Fix D** (finding 5): pass `info` from `onExit` to `handleExit`, and set `lost = !instance.expected || instance.forced || info.code !== 0 || info.signal !== null`.
- [ ] R3.5 **Fix E** (finding 6): `archived` reads `family.process` after `await hasUnarchivedThread` and returns if it is gone. Test for R3.4 and R3.5: the changed unit test "a family's process stops only when its last unarchived thread is archived":
  - a third family whose fake process exits with code 9 after `shutdown`; its groups reach the signal sink;
  - a fourth family whose process exits while `hasUnarchivedThread` is held; `archived` resolves and no stop is sent.
- [ ] R3.6 **Fix F** (finding 7): in `createSession`'s `catch`, stop a live `temporary.process` with `stopInstance` and keep the family; delete the family only when it has no process. Test: the new unit test "a process whose first thread failed to start is asked to stop and still ended at quit". A ready fake process rejects `createSession`; it then gets `shutdown`, and `shutdownAll` kills it after the budget if it stays alive.
- [ ] R3.7 **Fix G** (NOTEs 8, 9):
  - `deriveModelOnboardingState(undefined, ...)` returns `waitingForPi: true`, `requiresModelSelection: false`, the labels "Starting pi..." and no notice;
  - `NewThreadView` shows the `runtime-status` line with `t("runtime.starting")` while `waitingForPi`, instead of the onboarding banner;
  - `submitComposerToSession` awaits `store.ensureSessionReady(sessionRef)` before it resolves slash commands, when `options.userSubmit` is true.

  Test: the new core tests "new thread shows Starting pi and starts the thread once pi is ready" and "a slash command sent while pi starts runs once it is ready", plus a unit test in `apps/desktop/tests/unit/` for `deriveModelOnboardingState(undefined, ...)`.

- [ ] R3.8 Run every changed and new scenario command, `pnpm check`, and `pnpm --dir apps/desktop run test:e2e:core`. Then update the section 13 map with the rows listed at the end of design.md, "Review fix round 3".
