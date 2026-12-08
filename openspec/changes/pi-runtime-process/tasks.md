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

## 7. Integration

- [ ] 7.1 (core suite after merging jk: 653 passed, 2 failed; one fixed, one not reproducible; see the pull request) Run `pnpm check` and the full core suite `pnpm --dir apps/desktop run test:e2e:core`. Fix every failure. Then run every scenario command of this change once more and confirm each exits 0.
- [ ] 7.2 Run the desktop flows from `.agents/skills/verify-pi-gui/SKILL.md` on the real Electron surface with a real provider:
  - send, stream, threads, tools, stop, drafts and restart;
  - a thread with a slow-loading extension installed, to see "Starting pi..." and "pi is busy" in practice;
  - several threads in two families of one project with the lifecycle on: count the runtime processes and the `backlog mcp start` and `chrome-devtools-mcp` processes under the app (one backlog server for the project, as TASK-214 promises), and check that the Dock shows only pi-gui.
    Record what was run and the result in the pull request.
