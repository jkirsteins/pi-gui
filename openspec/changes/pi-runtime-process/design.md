# Design

## Context

See proposal.md for why. The facts below come from the code at `77789694` and shape the approach.

- `DesktopAppStore` constructs `PiSdkDriver` in main (`app-store.ts` ~369) and shares its `JsonCatalogStore` instance with it. The catalog is coordinated by an in-process mutation queue keyed by file path (`coordinatorsByPath`). No file lock exists, so a second process writing `catalogs.json` would lose updates.
- `PiSdkDriver` has two halves:
  - `SessionSupervisor` holds live pi sessions plus the workspace-level catalog work (`syncWorkspace`, `reconcileWorkspace`, `renameWorkspace`, `removeWorkspace`, `listWorkspaces`, `listSessions`, `getSessionFilePath`).
  - `RuntimeSupervisor` holds per-workspace runtime snapshots, settings writes, auth, MCP config and skill/extension lists. Main calls it through `driver.runtimeSupervisor` about 40 times.
  - `RuntimeSupervisor.ensureContext` runs `resourceLoader.reload()`, which executes extension factories. So it runs user extension code too, not only sessions.
- Main injects live callbacks into the driver:
  - read on every session load: `catalogStorage`, `isBuiltinExtensionEnabled`, `bundledMcpServers` and `extensionFlagValuesForSession`;
  - `onTurnCaptureBoundary(boundary, signal)` (git checkpoints in main);
  - the `desktopExtensions` observer;
  - `openUrl`;
  - `generateThreadTitleOverride` and `pickWorkspaceIconOverride` (test overrides).
- `builtinExtensions` are factories built in `main.ts`: orchestration, scheduled tasks, lifecycle and the Claude bridge.
  - The orchestration and scheduled-task factories close over bridges that call main's `store`.
  - The bridges use `ExtensionContext` only to find the thread (`sessionRefFromExtensionContext`: cwd + session id).
  - `ScheduledTaskToolUpdate.resolveSchedule` is a function value. Its body is `parseRepeatSchedule(mergeScheduleFields(existing, params))`, two pure functions in `scheduled-task-runtime.ts`.
- Extension view declarations carry a `backend` function. `DesktopExtensionViewOwner` in main calls `declaration.backend()` and hosts the Chord `FacetHost` (`extension-view-owner.ts` ~385). So authored backend code runs in main today.
- `SessionSupervisor.emit` awaits every listener, and each session has its own event queue (`queueDriverEvents`, `chainRecoveringEventQueue`). Main's handling of one event therefore finishes before the session's next event is delivered.
- Main never calls `closeSession`. Sessions stay open until quit.
- Session files have single-writer leases (`session-lease.ts`). A lease whose holder is a dead pid on the same host counts as dead, so another process can take it over.
- Four core specs patch `PiSdkDriver.prototype` inside main: `stop-running-prompt`, `scheduled-tasks`, `extension-draft-actions` and `transcript-annotations`. `session-lease.spec.ts` asserts that the lease holder pid is main's pid.

## Goals / Non-Goals

**Goals:**

- No pi extension code runs in Electron main.
- The process boundary keeps today's semantics:
  - the same driver methods and results;
  - per-session event order with listener backpressure;
  - error codes;
  - cancellation.
- Faults and process-wide state (`process.env`, cwd, module globals, singletons, leaks) stay inside one family.
- Each wait is visible as a runtime status in the affected threads.
- The test strategy uses no wall-clock thresholds.

**Non-Goals:**

- See proposal.md, Non-goals.
- Also out of scope:
  - changing pi-mono;
  - faster extension loading;
  - multi-window status beyond showing the same status in every window.

## Decisions

### 1. Host: Electron `utilityProcess`

The runtime runs in an Electron utility process forked from a dedicated bundle entry.

Spike, run on Electron 37.10.3 (the repo's version) on macOS, in `/tmp/pi-runtime-spike` outside the worktree. Each host forked a script that imports `@earendil-works/pi-coding-agent` 1.8.0.

| Measure                                              | `utilityProcess`                                                | `ELECTRON_RUN_AS_NODE` child (`fork`, `serialization: "advanced"`) |
| ---------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------ |
| Start to ready, pi loaded, warm                      | 535-616 ms (cold first run 866 ms)                              | 542-560 ms                                                         |
| pi import alone, warm                                | 404-495 ms                                                      | 439-454 ms                                                         |
| RSS with pi loaded                                   | 157-168 MB                                                      | 151-153 MB                                                         |
| 200,000 small messages, child to main                | 1.4-1.5 s, in order                                             | 8.3 s and 74 s in two runs, in order                               |
| Round trip, main to child to main                    | 79 us                                                           | not measured                                                       |
| 10 MB / 50 MB message, child to main                 | 113 / 261 ms, main event loop lag 11 / 57 ms                    | 140 / 255 ms, lag 11 / 39 ms                                       |
| Child busy-loops 3 s                                 | main lag 7-11 ms, 275 main timer ticks during it                | main lag 6-16 ms, 273 ticks                                        |
| `process.abort()` / `exit(3)` / SIGKILL in the child | `exit` codes 6 / 3 / 9, plus `child-process-gone` with a reason | `exit` signal SIGABRT / code 3 / signal SIGKILL                    |
| `process.versions.modules`                           | 136                                                             | 136                                                                |
| pid known to main                                    | yes (`child.pid`)                                               | yes                                                                |
| ESM entry and ESM package inside an `app.asar`       | loads                                                           | loads                                                              |
| Node compile cache (`module.enableCompileCache`)     | no measurable gain (pi import 404-495 ms either way)            | not measured                                                       |

Inside a utility process, `process.execPath` is `Electron Helper`. Run with `ELECTRON_RUN_AS_NODE=1`, it starts as Node 22.21.1 / Electron 37.10.3. `mcp-cli.ts` therefore still works there. Main still passes its own `process.execPath` in the runtime configuration, so spawned tools use the same binary as today.

Why `utilityProcess`:

- Streaming is many small messages. `utilityProcess` delivered them 6 to 50 times faster, and the `fork` IPC channel degraded badly under a burst.
- Electron reports crash reasons for utility processes.
- It does not depend on the `RunAsNode` fuse staying enabled.
- It can take `MessagePortMain` transfers if a later change wants direct renderer links.

Both hosts isolate main fully from a busy-looping child. Node tests in `packages/pi-sdk-driver/test` cannot create a utility process. They run the same host code under `child_process.fork` with plain Node, through a two-method port interface (`postMessage`, `onMessage`) plus an exit callback.

Alternatives:

- `ELECTRON_RUN_AS_NODE` child: rejected for throughput.
- `worker_threads` inside main: rejected, because the worker shares main's process. `process.env`, cwd, `process.exit` and native crashes would still take down the app.

### 2. Two kinds of runtime process

- **Family runtime**: one per thread family. It holds the live pi sessions of that family's threads, their extensions and their extension view backends.
- **Workspace runtime**: one for the app. It holds `RuntimeSupervisor`, which provides:
  - runtime snapshots;
  - settings and auth writes;
  - MCP config and `runMcpCli`;
  - skill and extension lists;
  - custom providers;
  - model scopes.

  It also runs `SessionSupervisor`'s session-file scanning (`syncWorkspace`, `reconcileWorkspace`) and the workspace catalog operations that sit next to it (`renameWorkspace`, `removeWorkspace`, `getSessionFilePath`). It starts when main first needs it and is never stopped for being idle, only at quit. After a crash it restarts under the same guard as a family, and its waiting requests reject. It has no thread to show a status in, so it adds no status text.

Main keeps:

- `listWorkspaces` and `listSessions`, answered straight from main's own catalog store;
- thread title and workspace icon generation (`generateThreadTitle`, `pickWorkspaceIcon`). Both use a small model session with an empty extension list (`small-model-session.ts`), so they run no extension code. Their test overrides stay where they are.

Why not run workspace-level work in some family's process: settings and model pickers must work with no thread open, and the result must not depend on which family happens to run. Why not run it in main: `resourceLoader.reload()` runs extension factories.

### 3. Family identity and routing

A family is identified by its root thread's session key. The router in main (`apps/desktop/electron/runtime/`) decides the family of each request:

1. **Child creation.** `createChildThreadRecord` passes the parent's ref to `createSession`. The router creates the child in the parent's family process. It records `child -> parent` in an in-memory pending-link map until `orchestrationChildren` holds the link.
2. **Any other request for a thread.** The router walks parent links (`orchestrationChildren`, then pending links) up to the root, and the root's key names the family. Orchestration links are persisted in `ui-state.json`, so routing after an app restart needs nothing new on disk.
3. **New thread from New thread, a scheduled task, or a fork's result.** The thread is its own root. A new standalone thread needs a process before its session id exists. The router starts a fresh process, creates the session there, then keys the family by the new session's key.
4. **Fork.** `forkSession` must run where the source session is live, because `resolveForkSource` calls `ensureRecord(sourceRef)`. Opening the source in a second process would conflict with its lease. So the router forks in the source's family process, closes the new session there (which releases its lease), and routes all later requests for the fork to the fork's own family. The fork is the root of its own family from the moment it exists, so it never changes family. It is only briefly hosted elsewhere while being created.
5. **Edge case.** If the app dies between child creation and the link being saved, the child has no saved link. On restart it is its own root. This is the same orphan case that orchestration already has.

### 4. Protocol

The protocol is versioned and typed, and lives in `packages/pi-sdk-driver/src/process/protocol.ts`. One ordered channel connects main to each process. Messages are structured-cloned, which supports `Date`, `Map`, `Uint8Array` and `URL`. Values that cannot cross (functions, class instances with behaviour) never appear in messages.

```ts
type MainToRuntime =
  | { kind: "request"; id: number; method: RuntimeMethod; params: unknown[] }
  | { kind: "cancelRequest"; id: number } // main aborted the signal it passed in params
  | { kind: "response"; id: number; ok: true; value: unknown }
  | { kind: "response"; id: number; ok: false; error: WireError }
  | { kind: "eventAck"; seq: number }
  | { kind: "ping"; n: number }
  | { kind: "config"; config: RuntimeConfigUpdate }
  | { kind: "shutdown" };

type RuntimeToMain =
  | { kind: "ready"; protocolVersion: number; pid: number }
  | { kind: "response"; id: number; ok: true; value: unknown }
  | { kind: "response"; id: number; ok: false; error: WireError }
  | { kind: "call"; id: number; method: HostMethod; params: unknown[] }
  | { kind: "cancel"; id: number } // the runtime aborted its own call
  | { kind: "event"; seq: number; event: SessionDriverEvent; subscription: string }
  | { kind: "pong"; n: number };

interface WireError {
  name: string;
  message: string;
  code?: string;
  details?: unknown;
}
```

- **Requests (main -> runtime).**
  - `RuntimeMethod` is every `SessionDriver` method except `subscribe`, plus the `PiSdkDriver` extras main uses: `appendThreadNote`, `archiveSessionIfIdle`, `reloadSessionWhenIdle`, `getTranscript`, `getSessionSchemaInfo` and `getSessionFilePath`.
  - Further methods: `watchSession` / `unwatchSession` (replacing `subscribe`), `closeSessions`, the extension view methods (section 7) and, on the workspace runtime, the `RuntimeSupervisor` methods main uses.
  - `listMcpServers` becomes async. `builtinExtensionName` is computed in main from the built-in names it already knows.
  - Stop is its own request (`cancelCurrentRun`). Some workspace runtime methods take callbacks and an `AbortSignal` (`login` callbacks, `runMcpCli`'s `onStdout` and `signal`). Main encodes a function in the params as `{ __fn: id }` and a signal as `{ __signal }`. The runtime turns a `__fn` into a function that calls main back (host method `callback`), and a `__signal` into a signal that aborts when main sends `cancelRequest` for that request.
  - A request for a family whose process main has asked to stop (idle stop) is not sent to that process. It waits until the process has exited, then a new process starts and takes it. So no request reaches a process that is closing its sessions.
- **Calls (runtime -> main).** `HostMethod` covers:
  - `catalog.*`: every `SessionFileCatalogStorage` method;
  - `turnCapture.boundary`: cancellable;
  - `views.changed` and `views.invalidated`: section 7;
  - `views.message`: frame traffic, sent without waiting for a response;
  - `openUrl`;
  - `mcpHub.server`: the hub address of a shared MCP server (section 14);
  - `orchestration.*` and `scheduledTasks.*`: section 6.

  A call the runtime aborts (the turn-capture `AbortSignal`) sends `cancel`. Main aborts the `AbortController` it passed to the handler.

- **Events.**
  - The runtime registers one listener per watched session. The listener posts `event` with a per-process sequence number and returns a promise that resolves when main's `eventAck` for that `seq` arrives.
  - Main runs each session's events through its own per-session queue and acks after its listeners finish.
  - This keeps today's backpressure: a session's next event waits for main. It also keeps per-session order: one ordered channel, and the driver already serialises per session.
  - Sessions do not block each other, because each session's queue awaits only its own acks.
  - Each event carries `subscription`, the session key it was watched under. Main queues and delivers by that key, not by the event's own `sessionRef`. An extension that switches its pi runtime to a new session in place (`newSession`, `fork`) emits events for the new session under the old subscription, and main must still deliver them.
  - The 79 us round trip makes a per-event ack affordable: one streamed reply is hundreds of events, not hundreds of thousands.
- **Errors.** Thrown errors become `WireError` and are rebuilt as `Error` with the same `name`, `message`, `code` and `details`. `SessionLeasedError` sends `holder` in `details`, and main's `isSessionLeasedError` already accepts `code === "SESSION_LEASED"`.
- **Exit.** When the process exits, every waiting request rejects with `RuntimeExitedError` (`code: "RUNTIME_EXITED"`), and every waiting runtime-to-main call is dropped. Each process instance has its own channel object, so nothing from an exited instance can reach a later one.
- **Handshake.** The runtime sends `ready` with `PROTOCOL_VERSION`. Main refuses a different version: it kills the process and fails the start with both numbers. Main and runtime ship in one bundle, so this guards against stale builds in dev, not against users.
- **Config push.**
  - The values the driver reads synchronously during a session load are pushed by main as `config` and cached in the runtime:
    - disabled built-ins;
    - enabled bundled MCP servers;
    - extension flag values per session;
    - the static options: `agentDir`, `additionalSkillPaths`, `turnCaptureTimeoutMs`, the lifecycle root, `claudeBridgeBundled`, main's `execPath` and the test gates. These static options travel once, at spawn, as JSON in the environment variable `PI_GUI_RUNTIME_CONFIG`; the pushed `config` messages carry the values that change.
  - `sharedMcpLostGeneration`, raised by main each time its MCP hub is lost (section 14).
  - The first `config` arrives before any request. Updates go out whenever main changes one of these values, and the channel orders them before later requests.
  - Pushing keeps the driver's callbacks synchronous and leaves main as the owner. Main pushes extension flag values for a session before its first request to that family, and again when they change.

### 5. Catalog: main is the only writer

- The runtime constructs the driver with a `RemoteCatalogStorage` that implements `SessionFileCatalogStorage` over `catalog.*` calls.
- Main answers those calls from its single `JsonCatalogStore`, so the existing mutation queue serialises all writers.
- `JsonCatalogStore` refuses to write when `PI_GUI_PROCESS_ROLE=runtime`, which main sets in every runtime process's environment. Code that constructs a store in a runtime process by mistake fails loudly instead of racing main.
- Reads also go through main. They cost one round trip each, against a store that main already caches in memory.

### 6. Built-in extensions and their bridges

- The runtime entry, `apps/desktop/electron/runtime/runtime-entry.ts`, is bundled by electron-vite as a second `main` input and loaded with `utilityProcess.fork`. It builds the built-ins itself, from the static config:
  - orchestration and scheduled tasks, with protocol-backed bridges;
  - `createLifecycleBuiltin(lifecycleRoot)`;
  - `bundledClaudeBridge()` when enabled.
- **Thread lookup.** A bridge method sends `{ cwd, sessionId }` taken from its `ExtensionContext`. Main resolves the thread with `findSessionRefByCwdAndSessionId`, as `sessionRefFromExtensionContext` does today, then runs the same store method it calls now.
- **Notification muting.** `muteNotifications` becomes a call that needs no response.
- **Schedule merge.** `updateScheduledTask` sends the tool's raw schedule fields (`scheduleFields`) instead of `resolveSchedule`. Main applies `parseRepeatSchedule(mergeScheduleFields(existing, fields))`.
- **Calling thread's workspace.** A runtime knows the calling thread's folder and session id, not its pi-gui workspace id. Where a scheduled-task tool fills in the caller's workspace (`session_id: "current"`, or no `workspace_id`), the runtime sends the stand-in `@caller`, and main replaces it with the workspace it resolves from `{ cwd, sessionId }`.
- **Test hooks.** The `runOrchestrationRuntimeTool` and `runScheduledTaskRuntimeTool` hooks keep testing main's handlers directly.
- **Shared state.** The lifecycle plugin's `dock.ts` keeps its `globalThis` store per process. All of a session's extensions share its family process, so that store needs no change.
- **Claude bridge environment.** The Claude bridge's write to `process.env` is one case of the process-wide state that now stays inside a family. The environment isolation scenario proves the general case.

### 7. Extension views

- **Split.** `DesktopExtensionViewOwner` keeps, in main:
  - source and frontend asset checks;
  - the `pi-extension://` protocol;
  - frame connections;
  - host actions;
  - the 10-second activation timeout.

  A new runtime-side view host, next to `desktop-extension-bridge.ts`, keeps the declarations with their `backend` functions. It runs `declaration.backend()` and `createFacetHost`, and owns each connection's `createChordServerConnection`.

- **Declarations.** `views.changed` carries declarations without `backend`: a runtime-assigned `declarationId`, `id`, `title`, `source`, and `frontend` as a string.
- **Activation and connections.** Main asks the runtime to `views.activate(target, generation, declarationId)` once the assets pass validation. Main also asks it to `views.connect`, `views.receive` and `views.close`, and `views.dispose` to dispose a backend whose view was removed, replaced or activated too late. When a thread's extensions are invalidated, the runtime revokes first and disposes its backends afterwards, so a stalled backend cannot hold up the invalidation. View requests go only to a running process: they never start one. Frame-bound messages come back as `views.message`.
- **Limits.** The transport's message and pending limits stay where they are enforced today.

### 8. Process lifetime

- **Start.** A family process starts when main first routes a request to that family. Opening a thread is such a request (`openSession`, `getTranscript`).
- **In use.** A thread is in use while any of these holds:
  - it is shown in any window;
  - its status is running;
  - it has queued messages;
  - it has a pending host UI request;
  - main has a request in flight for it.
- **Stop.** Once no thread of the family has been in use for the grace period (60 s; `PI_APP_RUNTIME_IDLE_GRACE_MS` overrides it, and tests set 0):
  - main sends `shutdown`;
  - the runtime closes every session (`closeAllSessions`, added to the driver), so `session_shutdown` handlers run and leases are released;
  - the runtime exits 0;
  - main marks that exit as expected.
- **Unused families stop.** This changes today's behaviour, where background sessions stay open forever. An extension timer in a thread that nobody is using stops with its family.
- **Quit.** Main sends `shutdown` to every runtime within its existing 5-second quit budget, and kills any process still alive when the budget ends.
- **Logs.** Utility processes start with `stdio: "pipe"`. Main forwards their output prefixed with `[pi-runtime <family>]`, so test output tails and logs keep runtime messages.

### 9. Heartbeat and status

- **Heartbeat.** Main pings each ready process every 500 ms. A process with a ping unanswered for more than 1 s is busy until the next pong.
- **States.** The family state machine is `stopped -> starting -> ready <-> busy`, then `restarting` after a crash and `crashLoop` after the guard trips.
- **Projection.** Main projects the state onto every `SessionRecord` of the family as `runtimeStatus?: "starting" | "restarting" | "busy" | "crashLoop"`. It is absent when ready or stopped.
- **Renderer.** The renderer shows one status line in the thread view above the composer (`role="status"`):
  - "Starting pi...";
  - "Restarting pi...";
  - "pi is busy", with a Restart pi button (section 10);
  - "The pi runtime keeps crashing", with a Restart button.

  The copy goes into every message catalog under `apps/desktop/src/i18n/messages`.

- **No timing in checks.**
  - The thresholds live only in product code.
  - The unit tests drive the heartbeat with an injected clock.
  - The core tests block the process until they release it, and wait for the text with Playwright's normal polling.
  - A slower machine only makes the busy text appear later. It cannot make a check fail.
- **Test gates.** Under `PI_APP_TEST_MODE`, `PI_APP_TEST_RUNTIME_START_GATE=<file>` holds each runtime before `ready` while the file exists. The gate is checked at every start, including the restart after a crash or Restart pi. So a test can let a family start normally, create the file, crash or restart the family, and observe "Restarting pi..." as surely as "Starting pi..." on a first start. Outside test mode the variable is ignored.
- **Visible texts and their checks.** Each visible text has a core scenario that observes it in the window. Section 13 maps them.

### 10. Crash recovery

- **Unexpected exit.** An exit that main did not ask for, from a family process, triggers these steps in order:
  1. Reject the process's waiting requests (`RUNTIME_EXITED`).
  2. Close the family's open questions and dialogs in main.
  3. For each thread that was running, set it to not running and remember to add the notice.
  4. Count the crash and check the guard.
  5. Set state `restarting`, start a new process, push the config, and re-watch and reopen every session of the family that is in use.
  6. For each remembered thread, call `appendThreadNote` with `customType: "pi-gui:runtime-interrupted"` and the text "Interrupted: the pi runtime stopped unexpectedly". The note is saved in the session file, survives restarts, and tells the model on its next turn that the previous turn was cut off.

  Nothing is re-sent. Queued messages that main holds are re-applied with `replaceQueuedMessages` and then behave as they do after a Stop. Drafts live in main's state and are never touched.

- **Restart pi (user-requested restart).** The "Restart pi" button next to "pi is busy" calls a restart IPC for the family. Main then:
  1. records the family's current process instance as ended by the user, so its exit is expected and not counted as a crash;
  2. kills it with `process.kill(pid, "SIGKILL")` (`TerminateProcess` on Windows), never with `utilityProcess.kill()`;
  3. on its exit, runs steps 1-3 and 5-6 of the crash path above, skipping step 4.

  The result for the user is the same as after a crash: a new process, sessions in use reopened, running turns ended with the saved interrupted note, nothing re-sent, drafts and queued messages kept. The crash count is neither raised nor reset. Main ignores a restart request for a family that is not busy or has no process.

  Spike (Electron 37.10.3, `/tmp/pi-runtime-spike/kill-main.mjs`): a utility process that busy-loops and has a `SIGTERM` handler, as `signal-exit` installs when pi loads, still ended with `utilityProcess.kill()`. The exit code was 0, the same as a clean shutdown. `SIGKILL` gave exit code 9. Main kills with `SIGKILL` so the kill never depends on the process's signal handling, and records the user restart before killing so the exit is never ambiguous.

- **Child processes end with their family's process.** Every process a family's commands started is ended whenever that family's process stops, for any reason: idle stop, crash, Restart pi or quit. This includes background processes whose command already finished, such as `sleep 300 &` or `npm run dev &`. The runtime reports each child it spawns, with whether it leads its own process group (pi's shell tool starts commands that way). Main keeps a group's record after its leader exits, because its background members are still in the group. Before ending anything, main lists the system's processes once (`ps -A -o pid=,pgid=,lstart=`). It ends a process, or a group, only when it can prove it is the one the runtime started, because a pid is reused once its process is gone:
  - a leader whose pid shows another start time than recorded is a reused pid and is left alone;
  - a group whose leader is gone but which still has members is the original group, since a pid is not reused while a process group with that id exists;
  - a single process is ended only with its recorded start time.

  After a crash or Restart pi, the new process starts only after this, so nothing of the old one still acts when the interrupted note appears. A process that has to outlive a turn will go through a managed-process tool (backlog TASK-250), not a background shell command. On Windows there are no process groups and no start-time check is wired, so nothing is ended there; that path is not covered by tests.

- **Orphaned tool calls.** A crash can leave a tool call with no result in the session file. pi-ai's `transformMessages` inserts a synthetic "No result provided" error result for such calls when it builds the next request (checked in `pi-ai/dist/api/transform-messages.js`), so the next turn works.
- **Leases.** The crashed process's leases name a dead pid on this host, so the new process takes them over (`isLeaseDead`).
- **Crash-loop guard.**
  - Main counts unexpected exits per family and resets the count when a turn in the family completes (`runCompleted`) or the user clicks Restart in the crash-loop state. At 3 it stops restarting and sets `crashLoop`.
  - Exits main asked for do not count: idle shutdown, quit, and Restart pi.
  - A count with no time window keeps the guard deterministic in tests and on loaded machines. TASK-147's "short window" example is replaced on purpose.
  - A family that crashes rarely between completed turns never trips the guard. A family that crashes on every start trips it after three tries.
- **Workspace runtime crashes.** The workspace runtime restarts the same way. With no thread to mark, its waiting requests reject, and the callers show their usual error.
- **Isolation.** Other families are never touched. Their processes, channels and queues are separate objects.

### 11. Where future limits plug in

TASK-187's cap on turns running at once can sit in the router: every `sendUserMessage` and queued start already passes through it per family. TASK-28's remote runtimes can implement the same port interface over SSH, because the protocol never assumes shared memory. Only the family processes would need it.

### 12. Tests

- `packages/pi-sdk-driver/test/runtime-process.test.mts`: protocol behaviour with the host in a real child process (plain Node `fork`) and a scripted pi session or a fake driver behind it.
- `packages/catalogs/test/json-catalog-store.test.mts`: the write refusal.
- `apps/desktop/tests/unit/runtime-families.spec.ts`: routing, lifetime, heartbeat and crash recovery, with a fake process spawner and an injected clock.
- `apps/desktop/tests/core/runtime-process.spec.ts`: the real Electron surface.
  - It uses the scripted OpenAI server and one project extension with these tools:
    - `report_pid`;
    - `spin_until_released`, which busy-loops while a gate file exists;
    - `crash_runtime`, which calls `process.abort()`;
    - `pick_color`, which calls `ctx.ui.select`.
  - The extension also has:
    - a `session_start` handler that aborts while a crash file exists;
    - a load-time pid record;
    - a desktop view whose backend reports `process.pid`.
  - The extension also has tools that set and read an environment variable, report `PATH`, write a marker line with `console.log`, and emit the notifications-muted event. It registers a model provider. Its view backend reports a random instance id and can ask for a task draft.
  - Test hooks in main, under `PI_APP_TEST_MODE` only:
    - `runtimeProcesses()` returns `{ kind, family, pid, state, sessionKeys }` for each process;
    - `signInUrlsOpened()` returns the links main's MCP sign-in handler received;
    - `notificationsMuted(sessionId)` asks the notification manager's own filter.
- `apps/desktop/tests/unit/runtime-entry.spec.ts`: the runtime's built-in list and the start gate outside test mode.
- `apps/desktop/tests/unit/runtime-bridges.spec.ts`: the runtime-side orchestration and scheduled-task bridges joined to main's handlers through an in-memory channel.
- `apps/desktop/tests/unit/extension-view-owner.spec.ts` (existing file): the activation timeout with a runtime that never answers.
- `apps/desktop/tests/production/packaged-runtime-process.spec.ts`: a packaged build, with the new script `test:prod:packaged-runtime`.

### 13. Promise-to-scenario map

Every promise in proposal.md and in this design is proven by the scenarios below. Capabilities: P = runtime-processes, S = runtime-status, R = runtime-recovery. Items that are implementation notes rather than behaviour carry no scenario of their own: the protocol's message shapes, file locations, the test-only patching of `RuntimeClient`, `docs/architecture.md`, and the measured memory and start times. Section 11 describes later work and promises nothing for this change.

**Where pi runs (proposal: runtime processes; design 1, 2, 6)**

| Promise                                                                                                     | Scenarios                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| pi and all extensions run outside main, in utility processes                                                | P "Extensions load and run outside main" (includes Settings loads and the Electron process type), P "The packaged app runs pi in a runtime process" |
| Built-ins are built in the runtime: orchestration, scheduled tasks, lifecycle, Claude bridge                | P "Built-in tools are offered and work in a thread", P "The runtime builds the built-ins from its configuration"                                    |
| Workspace runtime hosts snapshots, model, MCP, skill and extension lists, scanning, and is not idle-stopped | P "Settings read from the workspace runtime with no thread open", P "Workspace-level requests go to the workspace runtime"                          |
| Main keeps workspace and session lists and title and icon generation                                        | P "Workspace-level requests go to the workspace runtime"                                                                                            |
| Test start gate is inert outside test mode                                                                  | P "The start gate is ignored outside test mode"                                                                                                     |

**Families and lifetime (proposal: one process per family, start and exit; design 3, 8)**

| Promise                                                            | Scenarios                                                                                            |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Lead and children share a process, other families do not           | P "A lead and its child share a process"                                                             |
| Routing by saved links, during child creation and after restart    | P "A child is routed to its parent's family, also after a restart"                                   |
| New thread, scheduled-task thread and unlinked child are roots     | P "Standalone threads are roots"                                                                     |
| Fork is its own family, created through the source's process       | P "A fork is its own family"                                                                         |
| Process-wide state stays in its family; runtime gets main's `PATH` | P "An environment change stays in its family"                                                        |
| Starts when a thread is opened or given work                       | P "Unused families stop and start again on demand", P "Work for a stopped family starts its process" |
| In-use rules and grace period                                      | P "A family in use is kept"                                                                          |
| Idle stop closes sessions (`session_shutdown`, lease released)     | P "Unused families stop and start again on demand"                                                   |
| Quit ends every runtime, a blocked one included                    | P "Quitting ends every runtime process"                                                              |
| Runtime output reaches the app's log with a runtime mark           | P "An extension's log line shows with its runtime's mark"                                            |
| Leases held by runtime pids, still exclusive across instances      | P "A session lease is held by the runtime process"                                                   |

**Protocol, main -> runtime (design 4, 5)**

| Promise                                                            | Scenarios                                                                                                                                                                                                     |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Requests and responses for every driver method main uses           | P "Send, stream, a tool and stop", P "Drafts, thread switching and an app restart", P "The desktop core suite passes"                                                                                         |
| Per-session order, backpressure, sessions independent              | P "One session's events keep their order", P "The next event waits for main", P "Sessions do not hold each other back"                                                                                        |
| Errors keep name, message, code and details                        | P "Errors keep their code"                                                                                                                                                                                    |
| Waiting requests reject on exit                                    | P "Requests to an exited process are rejected"                                                                                                                                                                |
| Version handshake                                                  | P "Protocol versions must match"                                                                                                                                                                              |
| Config push: built-ins off, bundled MCP servers, flags per session | P "A pushed value applies to the next request", P "Switching a built-in off reaches an open thread", P "A child's extension flag reaches its runtime", P "Switching a bundled MCP server off reaches threads" |
| Heartbeat                                                          | S "Busy covers the whole family and nothing else", S "The busy text shows until the extension lets go"                                                                                                        |
| Shutdown                                                           | P "Unused families stop and start again on demand", R "Exits main asked for are not crashes"                                                                                                                  |
| Extension view requests (activate, connect, receive, close)        | P "A view's backend runs in the runtime process", P "A view's host action runs in main"                                                                                                                       |

**Protocol, runtime -> main (proposal: calls back to main; design 4, 5, 6, 7)**

| Call                                                          | Scenarios                                                                                                                                                                       |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalog.*`; main the only writer; store refuses in a runtime | P "Runtime catalog changes go through main", P "A store inside a runtime process refuses to write"                                                                              |
| `turnCapture.boundary` and its cancel                         | P "A turn's file changes are captured by main", P "An aborted call is cancelled in main"                                                                                        |
| `views.changed`, `views.message`                              | P "A view's backend runs in the runtime process", P "A view's host action runs in main"                                                                                         |
| `views.invalidated`                                           | P "Reloading gives a view a new backend"                                                                                                                                        |
| Activation timeout stays in main                              | P "A backend the runtime never activates times out in main"                                                                                                                     |
| `openUrl` (MCP sign-in links)                                 | P "An MCP sign-in link from a thread reaches main"                                                                                                                              |
| `muteNotifications`                                           | P "A thread mutes its notifications in main"                                                                                                                                    |
| `orchestration.*` (all tools, archive, stand down)            | P "A thread starts a child thread and a scheduled task", P "Every orchestration and scheduled-task call reaches main"                                                           |
| `scheduledTasks.*`, schedule merge in main                    | P "A thread starts a child thread and a scheduled task", P "Every orchestration and scheduled-task call reaches main", P "A schedule update keeps the fields the tool left out" |
| Host UI: questions and dialogs                                | P "An extension's question is answered in the window", P "Built-in tools are offered and work in a thread"                                                                      |

**Status and responsiveness (proposal: visible runtime status; design 9)**

| Promise                                              | Scenarios                                                                                                                      |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Window keeps reacting, other families keep streaming | S "Input works while an extension blocks its family", S "Other families keep streaming"                                        |
| "Starting pi..."                                     | S "Opening a thread whose runtime is starting", S "Starting covers the whole family and nothing else"                          |
| "pi is busy" with Restart pi                         | S "The busy text shows until the extension lets go", S "Busy covers the whole family and nothing else"                         |
| "Restarting pi..."                                   | R "Restarting pi shows until the new process is ready", R "Restart pi shows Restarting pi until the new process is ready"      |
| "The pi runtime keeps crashing" with Restart         | R "The guard trips and Restart recovers"                                                                                       |
| "Interrupted: the pi runtime stopped unexpectedly"   | R "A crash during a turn", R "Restart pi recovers a blocked family", R "The interrupted notice is saved and reaches the model" |

**Recovery (proposal: crash recovery, Restart pi; design 10)**

| Promise                                                                                                          | Scenarios                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Restart and reopen; running turns interrupted, not re-run; history, drafts, queue kept                           | R "A crash during a turn", R "Recovery steps in order"                                                                                                              |
| Interrupted note saved in the session and seen by the model                                                      | R "The interrupted notice is saved and reaches the model"                                                                                                           |
| Orphaned tool call after a crash mid-tool does not break the next turn                                           | R "A crash during a turn" (the crash happens inside a tool call)                                                                                                    |
| Leases of a crashed process are taken over                                                                       | R "A crash during a turn"                                                                                                                                           |
| Crash stays inside its family                                                                                    | R "Another family keeps working after a crash"                                                                                                                      |
| Shared MCP servers (TASK-214) survive a family crash and serve every family; `mcpHub.server` call and hub config | R "A crash leaves shared MCP servers working"                                                                                                                       |
| Restart pi: kill, recover, other families untouched                                                              | R "Restart pi recovers a blocked family", R "A user restart recovers like a crash, only for its family"                                                             |
| Restart pi ignored for a family that is not busy                                                                 | R "Restart pi does nothing for a family that is not busy"                                                                                                           |
| Restart pi does not count toward the guard                                                                       | R "A user restart does not count toward the crash-loop guard"                                                                                                       |
| Guard: 3 in a row, reset by a completed turn or Restart; expected exits do not count                             | R "Three crashes in a row stop restarts", R "A completed turn resets the count", R "Exits main asked for are not crashes", R "The guard trips and Restart recovers" |
| Workspace runtime restarts; waiting requests reject                                                              | R "The workspace runtime restarts after a crash"                                                                                                                    |

### 14. Shared MCP servers (from TASK-214)

This change **depends on TASK-214** (OpenSpec change `shared-mcp-servers`), which must be merged first.

- TASK-214 runs pi-gui's local MCP servers (the bundled Chrome DevTools server and the lifecycle's backlog server) once per scope in an MCP hub, a utility process that main starts.
- It adds the driver option `sharedMcpServer(name, scopeKey)`. Main answers it with the hub URL and access token header that a session registers with `pi.registerMcpServer()`.

This change keeps that working across the process boundary and does nothing more. As merged, TASK-214's option is `sharedMcpServer(request)`, where the request names a bundled server and the calling session (`{ sessionId, cwd }`), or carries an offer from the lifecycle's backlog server. It returns the address, or `undefined` to refuse.

- `sharedMcpServer` becomes the runtime-to-main call `mcpHub.server`. Main answers it with `SharedMcpServers.sharedMcpServer`, exactly as the in-process callback did.
- The answer is the whole address: the hub URL for that server and scope, and a `headers` object holding the access token. So the hub's port and token are **not** in the static runtime config; the runtime never needs them on their own.
- In-process, a refusal was a synchronous `undefined`. Across the boundary the answer is asynchronous, so main rejects the call instead. Both callers already treat a rejection as a refusal and fall back to running the server as a local command of the session: `bundledMcpExtension` and the lifecycle's backlog offer. The only visible difference is a warning line in the runtime's log.
- TASK-214's `onSharedMcpServersLost` (main saw the hub exit) reaches the runtimes as the config field `sharedMcpLostGeneration`. Main raises it and pushes it to every running process; the runtime calls its listeners when it grows, and sessions drop the old addresses and ask again.
- The pushed list of bundled servers keeps each server's `scope`, which tells the session to ask for a hub address.
- The hub belongs to main, not to any family. A family crash, restart or idle stop does not touch it. Its servers keep running for other families, and a restarted family reconnects.

The scenario "A crash leaves shared MCP servers working" (runtime-recovery) checks this. Its test uses three things from TASK-214:

- the test server fixture (`tests/helpers/pid-mcp-server.mjs`);
- the test-mode bundled server switch: `PI_APP_TEST_BUNDLED_MCP_SERVERS` with a `pid` entry whose `scope` is `"app"`; the model finds its `mcp__pid__whoami` tool with `tool_search`;
- the `mcpServers()` test hook, which returns `{ name, scopeKey, pid }` per running copy; the copy with `scopeKey` `"answers"` only serves Settings and is left out.

So the check needs the hub, and can pass only once TASK-214 is merged.

## Risks / Trade-offs

- [Some pi code still loads in main] -> Main still imports the `@pi-gui/pi-sdk-driver` package, so the pi library is loaded there, but no extension code runs in main. Main also keeps three MCP operations that use pi's MCP classes and run no extension: Settings' status read of bundled servers (`readBundledMcpStatus`), and bundled server sign-in and sign-out. Thread title and workspace icon generation stay in main as designed (section 2).
- [Visible change: a thread's first open after launch shows "Starting pi..." before its transcript] -> The transcript comes from the thread's runtime process, which starts on demand, so after launch the first thread shows "Starting pi..." and then its transcript, instead of the transcript at once.

- [Memory: about 160 MB per running family plus the workspace runtime] -> Families stop when unused. Memory scales with active tasks, not threads. The number is in the proposal so the user can weigh it.
- [First open of a family costs about 0.55 s warm, 0.9 s cold, before session load] -> "Starting pi..." shows during it. pi is no longer loaded in main at startup, which partly offsets it.
- [Large transcripts cross the channel: 50 MB costs main about 57 ms of deserialisation] -> Acceptable for the rare huge transcript, against a freeze of seconds today. Paging transcripts is a later option and is not needed for the specs.
- [A family blocked forever stays "pi is busy"] -> Restart pi kills and recovers it. Its running turn ends as interrupted, so any partial side effects of that turn stay as they were. The user chooses to restart, so this is not automatic.
- [Behaviour change: unused families stop, so in-process timers of their extensions stop] -> The 60 s grace period and the in-use rules cover visible and working threads. This is called out for the user.
- [Fork hand-off makes the fork pay a process start on first use] -> Shown as "Starting pi...". Forks are rare.
- [Per-event acks tie streaming speed to main's handling, as today] -> Same semantics as in-process. The measured round trip is 79 us.
- [Patching `PiSdkDriver.prototype` in tests no longer reaches the driver] -> The four specs patch the main-side `RuntimeClient` (exported from `@pi-gui/pi-sdk-driver`, which main loads unbundled) instead.
- [Runtime process inherits main's environment at spawn, so later changes to main's `process.env` do not reach it] -> Main sets `PATH` before any runtime starts. Values that change at runtime go through `config`.
- [Two app instances still share session files] -> Unchanged: leases keep their cross-instance exclusion, now held by runtime pids.

## Migration Plan

- There is no data migration. `catalogs.json`, `ui-state.json` (orchestration links) and session files keep their formats.
- The change lands behind no flag, because a flag would keep two execution paths alive. Rollback is reverting the merge.
- Order of work is in tasks.md. The protocol and host are tested in isolation first. Then the desktop switches over in one step, because main cannot run half its threads in-process without keeping the old path.

## Open Questions

- The grace period is 60 s and the crash-loop count is 3. Both are constants that can be tuned later without changing the specs.

## Size

This is large but one coherent change. Splitting it would leave main running some extension code after the first part: the process boundary, built-in bridges and extension views must move together for "no extension code in main" to hold. If the lead wants smaller pull requests, the split that keeps every part shippable is:

1. protocol, host and client with node tests (no behaviour change);
2. the switch-over with family routing, lifetime, status and crash recovery.

Both can be ordered checkpoints of one pull request instead.

Shared MCP servers were split out on the user's decision: they are TASK-214, change `shared-mcp-servers`, which lands first (section 14).
