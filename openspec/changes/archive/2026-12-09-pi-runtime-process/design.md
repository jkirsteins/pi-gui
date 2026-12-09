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
  - A request for a family whose process main has asked to stop (its task was archived) is not sent to that process. It waits until the process has exited, then a new process starts and takes it. So no request reaches a process that is closing its sessions (section 8).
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

- **Launch (TASK-254).** The window never waits for a runtime process. `store.initialize()` builds the first state from what main owns: `ui-state.json`, the catalog (`listWorkspaces`, `listSessions`) and the scheduled tasks. It awaits no runtime request.
  - The startup workspace sync (`syncStartupWorkspace`, which scans session files in the workspace runtime) runs in the background after `initialize()`. It refreshes the state when it finishes.
  - The restored thread's transcript loads like any first open, in its family's process, showing "Starting pi...".
  - So the window opens, and quit works, even when no runtime process ever becomes ready. In the first build, `main.ts` awaited `store.initialize()`, which awaited the workspace runtime, before it opened the window. About 3 in 600 test launches then hung with no window.
- **Start.** A family process starts when main first routes a request to that family. Opening a thread is such a request (`openSession`, `getTranscript`). Every start checks, right before it spawns, that the app is not quitting and that the family is not in the crash-loop state.
- **No idle stop.** A family's process runs, used or not, until one of two things happens:
  - no thread of the family is unarchived;
  - the app quits.

  The idle-stop machinery of the first build is gone: the grace period, the idle timer, `usageChanged` and the "in use" bookkeeping (`isInUse`, `inFlight`). Before TASK-147, sessions also stayed open until quit, so an extension's timers keep running as they did then.

- **When the family ends.** Archiving runs through main's store (`archiveSession`, `archiveTask`, archiving a lead with the threads it started, the done stand-down's `archiveDescendants`). After an archive completes, the store checks whether any thread of that family is still unarchived. If none is, it calls `router.stopFamily(ref)`.
  - At done, the stand-down archives the lead's workers, but the lead stays unarchived. So the family's process keeps running until the user archives the lead, normally through the archive offer. See Open Questions.
  - A thread that is unarchived and used again starts a new process on demand, like any first use.
- **Clean stop**, for an archived family and for quit:
  1. Main marks the instance as expected and sends `shutdown`.
  2. The runtime closes every session (`closeAllSessions`), so `session_shutdown` handlers run and leases are released.
  3. The runtime ends the process groups its commands started. It tracks them itself (`child-tracking.ts`) and sends each a `SIGKILL`. It is their parent and still holds the group ids, so no other process can have taken them.
  4. The runtime exits 0.

  Main waits for the exit within a bounded wait: `STOP_BUDGET_MS`, 5 s, on the router's clock. If the process has not exited by then, main kills it with `SIGKILL` and ends the groups the runtime reported, exactly as after a crash (section 10).

- **A request during a stop.** A request for a family whose process is stopping waits until that process has exited, then starts a new one. It never reaches the closing process. While it waits, the family shows "Starting pi...".
- **Quit.**
  - Main sets `quitting` first, so no later request starts a process.
  - A process that has not reported ready holds no session, so main kills it at once.
  - Every ready process gets the clean stop above within the app's existing 5-second quit budget. Main kills any process still alive when the budget ends and ends its reported groups.
  - Quit never waits for `initialize()` or for a runtime to become ready.
- **Logs.** Utility processes start with `stdio: "pipe"`. Main forwards their output prefixed with `[pi-runtime <family>]`, so test output tails and logs keep runtime messages.

### 9. Heartbeat and status

- **Heartbeat.** Main pings each ready process every 500 ms. A process with a ping unanswered for more than 1 s is busy until the next pong.
- **States.** A family is in one of these states:
  - `stopped` and `ready`, which show nothing;
  - `starting`;
  - `busy` (a ready process that missed a heartbeat);
  - `crashed`: the process exited unexpectedly or by Restart pi, and no request has started a new one yet;
  - `crashLoop`.

  The state machine is `stopped -> starting -> ready <-> busy`. An unexpected exit leads to `crashed`, or to `crashLoop` on the third one in a row. A request in `crashed` goes to `starting`, shown as "Restarting pi...". Restart in `crashLoop` goes to `stopped`. A clean stop goes to `stopped`. There is no `restarting` state: "Restarting pi..." is `starting` with the flag `afterCrash` set.

- **Projection.** Main projects the state onto every `SessionRecord` of the family as `runtimeStatus?: "starting" | "restarting" | "stoppedUnexpectedly" | "busy" | "crashLoop"`. It is absent when stopped or ready.
  - After a user's Restart pi the family is `crashed` too, but shows no status: the user caused it. `stoppedUnexpectedly` is projected only after an unexpected exit.
- **Workspace runtime.** Its state is projected once, as `DesktopAppState.workspaceRuntimeStatus?: "starting" | "restarting"`. Settings shows "Starting pi..." at the top while it is set.
- **Renderer.** The thread view shows one status line above the composer (`role="status"`):
  - "Starting pi...";
  - "Restarting pi...";
  - "pi stopped unexpectedly";
  - "pi is busy", with a Restart pi button (section 10);
  - "The pi runtime keeps crashing", with a Restart button.

  The copy goes into every message catalog under `apps/desktop/src/i18n/messages`.

- **No timing in checks.**
  - The thresholds live only in product code.
  - The unit tests drive the heartbeat and the stop budget with an injected clock.
  - The core tests block the process until they release it, and wait for the text with Playwright's normal polling.
  - A slower machine only makes a status appear later. It cannot make a check fail.
- **Test gates.** Under `PI_APP_TEST_MODE`, `PI_APP_TEST_RUNTIME_START_GATE=<file>` holds each runtime before `ready` while the file exists. The gate is read at every start, so a test can let a family start normally, create the file, crash the family, and observe "Restarting pi..." on the next use. Outside test mode the variable is ignored.
- **Visible texts and their checks.** Each visible text has a core scenario that observes it in the window. Section 13 maps them.

### 10. Crash handling

- **Unexpected exit.** An exit that main did not ask for, from a family process, triggers these steps synchronously, in one turn of main's event loop:
  1. Reject the process's waiting requests (`RUNTIME_EXITED`). This already happens in `RuntimeClient`.
  2. Record, in `family.interrupted`, the threads of the family that were running.
  3. Call the store's `onFamilyLost(refs, { cause })` for the threads the process held open. The store then:
     - closes their questions and dialogs;
     - marks the running threads idle;
     - moves each thread's queued messages into its composer draft.
  4. Count the crash. At 3 set `crashLoop`, otherwise `crashed`.
  5. Start ending the reported process groups (below), and keep the promise as `family.childrenEnding`.

  Nothing is reopened and nothing is started. The next request for a thread of the family awaits `childrenEnding`, checks `quitting` and the guard again, and starts a new process. It then opens only the sessions it needs, from their files, as any first use does.

- **Queued messages go to the composer.** Main, not the runtime, owns the queue (`getQueuedComposerMessages`). For each thread with queued messages, the store builds a new draft:
  - the current draft text;
  - then each queued message's text, in queue order;
  - each part separated by a blank line, with empty parts skipped.

  It sets the draft with the existing `setComposerDraftForSession(ref, draft, "queued-message-edit")`, so the window's composer shows it as it shows an edited queued message today. It adds the queued messages' attachments to the composer's attachments, then empties the queue. The dead process's pi queue went with it. So no message can be sent twice, by design: nothing is ever replayed.

- **The interrupted note.** A request for a thread in `family.interrupted` first removes the thread from that set. Then, in the new process, it sends `appendThreadNote(ref, { customType: "pi-gui:runtime-interrupted", text: "Interrupted: the pi runtime stopped unexpectedly" })`, and only then the request itself.
  - The note is removed from the set before it is sent, so it is saved at most once, also if the new process crashes right after.
  - It is saved in the session file, survives restarts, and the model reads it on the next turn.
  - The new process writes it, because it holds the session's lease when it opens the session for the request. Main never writes pi session files: that would add a second writer to a leased file, and a second copy of pi's session format in main. The other option, main appending to the file at crash time, was rejected for that reason.
  - Cost: `family.interrupted` lives in memory. If the app quits before the thread is used again, the note is not saved. The transcript then shows the turn ended without a reply, which pi-ai handles (below).
- **Orphaned tool calls.** A crash can leave a tool call with no result in the session file. pi-ai's `transformMessages` inserts a synthetic "No result provided" error result for such calls when it builds the next request (checked in `pi-ai/dist/api/transform-messages.js`), so the next turn works.
- **Leases.** The crashed process's leases name a dead pid on this host, so the new process takes them over (`isLeaseDead`).
- **Ending the children of a lost process.** This applies only after a crash, after Restart pi, and after main had to kill a process that did not stop in time. On a clean stop the runtime ends its own groups (section 8).
  - Main lists the system's processes once (`ps -A -o pid=,pgid=,lstart=`).
  - It ends each reported group that still has a member, unless the group id now names a process that started more than a second after the group was reported.
  - This keeps the first build's `endChildGroups`. Its known limits are in proposal.md, Non-goals.
- **Restart pi (user-requested restart).** The "Restart pi" button next to "pi is busy" calls a restart IPC for the family. Main then:
  1. records the instance as ended by the user;
  2. kills it with `process.kill(pid, "SIGKILL")`, never with `utilityProcess.kill()`;
  3. on its exit, runs the unexpected-exit steps above, except step 4.

  The family goes to `crashed` with no status shown. Running threads get the note on their next use, queued messages move to the composer, and the next use starts a new process, showing "Restarting pi...". The crash count is neither raised nor reset. Main ignores a restart request for a family that is not busy.

  Spike (Electron 37.10.3, `/tmp/pi-runtime-spike/kill-main.mjs`): a utility process that busy-loops and has a `SIGTERM` handler, as `signal-exit` installs when pi loads, still ended with `utilityProcess.kill()`. The exit code was 0, the same as a clean shutdown, while `SIGKILL` gave exit code 9. Main kills with `SIGKILL` so the kill never depends on the process's signal handling, and records the user restart before killing so the exit is never ambiguous.

- **Crash-loop guard.**
  - Main counts unexpected exits per family. It resets the count when a turn in the family completes (`runCompleted`) or the user clicks Restart in the crash-loop state. At 3 it sets `crashLoop`.
  - In `crashLoop`, requests fail with `RuntimeCrashLoopError` and start no process.
  - Restart resets the count and sets `stopped`. The next request starts a process.
  - Exits main asked for do not count: an archived family's stop, quit, and Restart pi.
  - The count has no time window, which keeps the guard deterministic in tests and on loaded machines.
  - With lazy starts, each crash needs a use. The guard matters for uses nobody clicks: scheduled tasks, child-thread notices and messages from other threads.
- **Workspace runtime crashes.** Its waiting requests reject, and the callers show their usual error. The next request starts a new one, under the same guard. It holds no queue, no thread and no note.
- **Isolation.** Other families are never touched. Their processes, channels and queues are separate objects.

### 11. Where future limits plug in

TASK-187's cap on turns running at once can sit in the router: every `sendUserMessage` and queued start already passes through it per family. TASK-28's remote runtimes can implement the same port interface over SSH, because the protocol never assumes shared memory. Only the family processes would need it.

### 12. Tests

- `packages/pi-sdk-driver/test/runtime-process.test.mts`: protocol behaviour with the host in a real child process (plain Node `fork`) and a scripted pi session or a fake driver behind it.
- `packages/catalogs/test/json-catalog-store.test.mts`: the write refusal.
- `apps/desktop/tests/unit/runtime-families.spec.ts`: routing, lifetime, heartbeat and crash handling, with a fake process spawner, a fake process-group signal sink and an injected clock.
- `apps/desktop/tests/core/runtime-process.spec.ts`: the real Electron surface.
  - It uses the scripted OpenAI server and one project extension with these tools:
    - `report_pid`;
    - `spin_until_released`, which busy-loops while a gate file exists;
    - `crash_runtime`, which calls `process.abort()`;
    - `pick_color`, which calls `ctx.ui.select`.
  - The extension also has:
    - a `session_start` handler that aborts while a crash file exists, and a `session_shutdown` record;
    - a load-time pid record;
    - a desktop view whose backend reports `process.pid`.
  - The extension also has tools that set and read an environment variable, report `PATH`, write a marker line with `console.log`, and emit the notifications-muted event. It registers a model provider. Its view backend reports a random instance id and can ask for a task draft.
  - A local shell command leaves a background process whose pid the test reads, for the child-cleanup scenarios.
  - Test hooks in main, under `PI_APP_TEST_MODE` only:
    - `runtimeProcesses()` returns `{ kind, family, pid, state, sessionKeys }` for each process;
    - `signInUrlsOpened()` returns the links main's MCP sign-in handler received;
    - `notificationsMuted(sessionId)` asks the notification manager's own filter.
- `apps/desktop/tests/unit/runtime-entry.spec.ts`: the runtime's built-in list and the start gate outside test mode.
- `apps/desktop/tests/unit/runtime-bridges.spec.ts`: the runtime-side orchestration and scheduled-task bridges joined to main's handlers through an in-memory channel.
- `apps/desktop/tests/unit/extension-view-owner.spec.ts` (existing file): the activation timeout with a runtime that never answers.
- `apps/desktop/tests/production/packaged-runtime-process.spec.ts`: a packaged build, with the new script `test:prod:packaged-runtime`.

### 13. Promise-to-scenario map

Every promise in proposal.md and in this design is proven by the scenarios below. Capabilities: P = runtime-processes, S = runtime-status, R = runtime-recovery.

Some items are implementation notes rather than behaviour, and have no scenario of their own: the protocol's message shapes, file locations, the test-only patching of `RuntimeClient`, `docs/architecture.md`, and the measured memory and start times. Section 11 describes later work, and section 15 history; neither promises anything. The known limits D and E and the missing start timeout are non-goals.

**Where pi runs (proposal: runtime processes; design 1, 2, 6)**

| Promise                                                                                                     | Scenarios                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| pi and all extensions run outside main, in utility processes                                                | P "Extensions load and run outside main" (includes Settings loads and the Electron process type), P "The packaged app runs pi in a runtime process" |
| Built-ins are built in the runtime: orchestration, scheduled tasks, lifecycle, Claude bridge                | P "Built-in tools are offered and work in a thread", P "The runtime builds the built-ins from its configuration"                                    |
| Workspace runtime hosts snapshots, model, MCP, skill and extension lists, and scanning, and runs until quit | P "Settings read from the workspace runtime with no thread open", P "Workspace-level requests go to the workspace runtime"                          |
| Main keeps workspace and session lists and title and icon generation                                        | P "Workspace-level requests go to the workspace runtime"                                                                                            |
| Test start gate is inert outside test mode                                                                  | P "The start gate is ignored outside test mode"                                                                                                     |

**Families and lifetime (proposal: one process per family, start and stop; design 3, 8)**

| Promise                                                                                                                                                       | Scenarios                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Lead and children share a process, other families do not                                                                                                      | P "A lead and its child share a process"                                                                                              |
| Routing by saved links, during child creation and after restart                                                                                               | P "A child is routed to its parent's family, also after a restart"                                                                    |
| New thread, scheduled-task thread and unlinked child are roots                                                                                                | P "Standalone threads are roots"                                                                                                      |
| Fork is its own family, created through the source's process                                                                                                  | P "A fork is its own family"                                                                                                          |
| Process-wide state stays in its family; runtime gets main's `PATH`                                                                                            | P "An environment change stays in its family"                                                                                         |
| Starts when a thread is opened or given work, also after its family stopped                                                                                   | P "Work for a stopped family starts its process", P "Archiving a task ends its family's process and its children"                     |
| No idle stop; stop only when no thread is unarchived                                                                                                          | P "A process stops only when its last unarchived thread is archived"                                                                  |
| Clean stop by the runtime: sessions closed (`session_shutdown`, lease released), its own groups ended; main kills and ends groups only after the bounded wait | P "Archiving a task ends its family's process and its children", P "A process stops only when its last unarchived thread is archived" |
| Quit ends every runtime and their children, a blocked one included                                                                                            | P "Quitting ends every runtime process"                                                                                               |
| A failed create's process is stopped, and still ended at quit                                                                                                 | P "A process whose first thread failed to start is still stopped"                                                                     |
| Quit works while a runtime has not started                                                                                                                    | S "The window opens and quits while pi has not started"                                                                               |
| Runtime output reaches the app's log with a runtime mark                                                                                                      | P "An extension's log line shows with its runtime's mark"                                                                             |
| Leases held by runtime pids, still exclusive across instances                                                                                                 | P "A session lease is held by the runtime process"                                                                                    |

**Protocol, main -> runtime (design 4, 5)**

| Promise                                                            | Scenarios                                                                                                                                                                                                     |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Requests and responses for every driver method main uses           | P "Send, stream, a tool and stop", P "Drafts, thread switching and an app restart", P "The desktop core suite passes"                                                                                         |
| Per-session order, backpressure, sessions independent              | P "One session's events keep their order", P "The next event waits for main", P "Sessions do not hold each other back"                                                                                        |
| Errors keep name, message, code and details                        | P "Errors keep their code"                                                                                                                                                                                    |
| Waiting requests reject on exit                                    | P "Requests to an exited process are rejected", R "A crash ends the family's work and starts nothing"                                                                                                         |
| Version handshake                                                  | P "Protocol versions must match"                                                                                                                                                                              |
| Config push: built-ins off, bundled MCP servers, flags per session | P "A pushed value applies to the next request", P "Switching a built-in off reaches an open thread", P "A child's extension flag reaches its runtime", P "Switching a bundled MCP server off reaches threads" |
| Heartbeat                                                          | S "Busy covers the whole family and nothing else", S "The busy text shows until the extension lets go"                                                                                                        |
| Shutdown                                                           | P "Archiving a task ends its family's process and its children", R "Exits main asked for are not crashes"                                                                                                     |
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
| `mcpHub.server` (TASK-214)                                    | R "A crash leaves shared MCP servers working"                                                                                                                                   |
| Host UI: questions and dialogs                                | P "An extension's question is answered in the window", P "Built-in tools are offered and work in a thread"                                                                      |

**Window and status (proposal: the window never waits, visible runtime status; design 9)**

| Promise                                                                             | Scenarios                                                                                                                               |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Window opens at once from main's catalog; thread and Settings show "Starting pi..." | S "The window opens and quits while pi has not started"                                                                                 |
| No runtime start at launch or on refresh; stale running shown idle                  | S "The window opens and quits while pi has not started", R "A crash during a turn"                                                      |
| Actions taken while pi starts wait visibly and run once                             | S "New thread shows Starting pi and starts the thread once pi is ready", S "A slash command sent while pi starts runs once it is ready" |
| Window keeps reacting, other families keep streaming                                | S "Input works while an extension blocks its family", S "Other families keep streaming"                                                 |
| "Starting pi..."                                                                    | S "Opening a thread whose runtime is starting", S "Starting covers the whole family and nothing else"                                   |
| "pi is busy" with Restart pi                                                        | S "The busy text shows until the extension lets go", S "Busy covers the whole family and nothing else"                                  |
| "pi stopped unexpectedly"                                                           | R "A crash during a turn"                                                                                                               |
| "Restarting pi..."                                                                  | R "Restarting pi shows while the next use starts the process", R "Restart pi shows Restarting pi while the next use starts the process" |
| "The pi runtime keeps crashing" with Restart                                        | R "The guard trips and Restart recovers"                                                                                                |
| "Interrupted: the pi runtime stopped unexpectedly"                                  | R "The note reaches the model and stays", R "Restart pi recovers a blocked family"                                                      |

**Crash handling (proposal: crash handling without replay, Restart pi, guard; design 10)**

| Promise                                                                                            | Scenarios                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No process until next use; questions closed; running threads idle; history and drafts kept         | R "A crash during a turn", R "A crash ends the family's work and starts nothing"                                                                                            |
| Sessions reopen from their files on next use, no bulk reopen                                       | R "A crash ends the family's work and starts nothing" (only the used thread is opened)                                                                                      |
| Queued messages move to the composer, never sent on their own                                      | R "Queued messages go back to the composer and are not sent", R "A user restart ends only its family's work, like a crash"                                                  |
| Interrupted note saved once, before the first request, seen by the model, kept                     | R "The note is saved once, before the thread's first request", R "The note reaches the model and stays"                                                                     |
| Orphaned tool call after a crash mid-tool does not break the next turn                             | R "A crash during a turn" (the crash happens inside a tool call)                                                                                                            |
| Leases of a crashed process are taken over                                                         | R "A crash during a turn"                                                                                                                                                   |
| Main ends the reported process groups after a crash or Restart pi                                  | R "A crash ends the processes its family's commands started", R "A user restart ends only its family's work, like a crash"                                                  |
| Crash stays inside its family                                                                      | R "Another family keeps working after a crash"                                                                                                                              |
| Shared MCP servers (TASK-214) survive a family crash and serve every family                        | R "A crash leaves shared MCP servers working"                                                                                                                               |
| Restart pi: kill only that family, end its work, start on next use                                 | R "Restart pi recovers a blocked family", R "A user restart ends only its family's work, like a crash"                                                                      |
| Restart pi ignored for a family that is not busy                                                   | R "Restart pi does nothing for a family that is not busy"                                                                                                                   |
| Restart pi does not count toward the guard                                                         | R "A user restart does not count toward the crash-loop guard"                                                                                                               |
| Guard: 3 in a row refuse starts; reset by a completed turn or Restart; expected exits do not count | R "Three crashes in a row refuse further starts", R "A completed turn resets the count", R "Exits main asked for are not crashes", R "The guard trips and Restart recovers" |
| Workspace runtime starts again on the next request; waiting requests reject                        | R "The workspace runtime restarts after a crash"                                                                                                                            |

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
- The hub belongs to main, not to any family. A family crash, restart or stop does not touch it. Its servers keep running for other families, and a restarted family reconnects.

The scenario "A crash leaves shared MCP servers working" (runtime-recovery) checks this. Its test uses three things from TASK-214:

- the test server fixture (`tests/helpers/pid-mcp-server.mjs`);
- the test-mode bundled server switch: `PI_APP_TEST_BUNDLED_MCP_SERVERS` with a `pid` entry whose `scope` is `"app"`; the model finds its `mcp__pid__whoami` tool with `tool_search`;
- the `mcpServers()` test hook, which returns `{ name, scopeKey, pid }` per running copy; the copy with `scopeKey` `"answers"` only serves Settings and is left out.

So the check needs the hub, and can pass only once TASK-214 is merged.

### 15. Why the lifecycle was simplified (review of PR #49)

The first build (PR #49, about +8,700 lines, 2,800 of them process management) passed 50 of 55 blocking review findings in two fix rounds (`.pi/task/review-log.md`). The five left were all races around a process ending:

- **A:** a queued message reached the model twice after a double crash.
- **B:** quitting during recovery left a runtime running.
- **C:** an idle reopen skipped killing the old process groups.
- **D:** non-detached children survive.
- **E:** pid reuse can still be signalled in rare cases.

The causes were in the design, not in the code:

1. main copied each thread's queue and running state and replayed it into a new process;
2. many ways for a process to end raced each other (idle stop, crash, Restart pi, version mismatch, quit);
3. main killed grandchildren by pid after their parent was dead;
4. idle stop existed only to save memory, but caused most of the races;
5. the window waited for a runtime at launch (TASK-254).

The user decided to remove the mechanisms instead of patching them:

| Mechanism                                                                                                              | Replaced by                                                                                                   | Removes                    |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Idle stop, grace period, "in use" tracking                                                                             | Stop only when no thread of the family is unarchived, or at quit                                              | C, most stop/crash races   |
| Eager restart with bulk reopen, queue replay, note during recovery (`recover`, `Held`, `recoveringInstance`, `resume`) | Lazy restart on next use; queue moved to the composer; note saved before the thread's first request           | A, B                       |
| Main killing groups after every exit                                                                                   | The runtime ends its own groups on a clean stop; main does it only after a crash, Restart pi or a forced kill | most uses of the pid check |
| `await store.initialize()` waiting for the workspace runtime before the window opens                                   | Window from main's catalog, startup workspace sync in the background                                          | TASK-254                   |

D and E remain as known limits (proposal.md, Non-goals). They now apply only after a crash, Restart pi or a forced kill.

## Risks / Trade-offs

- [Some pi code still loads in main] -> Main still imports the `@pi-gui/pi-sdk-driver` package, so the pi library is loaded there, but no extension code runs in main. Main also keeps three MCP operations that use pi's MCP classes and run no extension: Settings' status read of bundled servers (`readBundledMcpStatus`), and bundled server sign-in and sign-out. Thread title and workspace icon generation stay in main as designed (section 2).
- [Visible change: a thread's first open after launch shows "Starting pi..." before its transcript] -> The transcript comes from the thread's runtime process, which starts on demand, so after launch the first thread shows "Starting pi..." and then its transcript, instead of the transcript at once. The window itself no longer waits (section 8).
- [Memory: about 160 MB per running family plus the workspace runtime, with no idle stop] -> Memory follows the families used since launch whose task is not archived. Archiving a task frees its family, and nothing starts at launch until a thread is used. A pause for families is TASK-187. The number is in the proposal so the user can weigh it.
- [First open of a family costs about 0.55 s warm, 0.9 s cold, before session load] -> "Starting pi..." shows during it. pi is no longer loaded in main at startup, which partly offsets it.
- [Large transcripts cross the channel: 50 MB costs main about 57 ms of deserialisation] -> Acceptable for the rare huge transcript, against a freeze of seconds today. Paging transcripts is a later option and is not needed for the specs.
- [A family blocked forever stays "pi is busy"] -> Restart pi kills it, and the next use starts a new one. Its running turn ends as interrupted, so any partial side effects of that turn stay as they were. The user chooses to restart, so this is not automatic.
- [A crash leaves its queued messages in the composer, so the user must send them again] -> Chosen on purpose: a message is never sent twice, and the user sees what did not run.
- [The interrupted note lives in memory until the thread's next use, so it is lost if the app quits first] -> The transcript still shows the turn ended without a reply. Main never writes pi session files (section 10).
- ["Starting pi..." can show forever if a runtime never becomes ready] -> It is visible, never a freeze, and quit still works. A timeout with Retry is left out (proposal.md, Non-goals).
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

- **Does a lead reaching done end its family's process before the lead is archived?** The user's rule is that a family's process ends when no thread of the family is unarchived. At done, the stand-down archives the lead's workers, but the lead itself stays unarchived and is still running the turn that moved the task to done. Stopping at done would need the idle bookkeeping this change removes: wait for the lead's turn to end, and watch for new uses. So this design stops the process when the lead is archived, normally through the archive offer that done shows. Until then the process keeps running (about 160 MB). If the user wants the stop at done itself, it is one scenario and a hook on the lead's run end.
- The stop budget is 5 s and the crash-loop count is 3. Both are constants that can be tuned later without changing the specs.

## Size

This is large but one coherent change. Splitting it would leave main running some extension code after the first part: the process boundary, built-in bridges and extension views must move together for "no extension code in main" to hold. If the lead wants smaller pull requests, the split that keeps every part shippable is:

1. protocol, host and client with node tests (no behaviour change);
2. the switch-over with family routing, lifetime, status and crash handling.

Both can be ordered checkpoints of one pull request instead.

Shared MCP servers were split out on the user's decision: they are TASK-214, change `shared-mcp-servers`, which lands first (section 14).

## Review fix round 3

Review of `396681b2` (`.pi/task/review-log.md`, worktree only): 7 BLOCKING findings and 2 NOTEs that the user wants fixed, because they leave a wait with no visible reason. All 9 are accepted; none is refuted. Each was checked against the code at `396681b2`, as listed below. Findings 1 and 2 have one cause and get one fix, and so do the two NOTEs. The plan mostly removes code.

### Findings and evidence

1. **Launch waits on a saved "running" thread.**
   - Accepted. `refreshState` always awaits `ensureSubscriptionsForSessions` (`app-store.ts` ~3068), even with `loadRuntimes: false`.
   - That function opens every catalog row whose status is `running` (~3337), which starts its family's runtime.
   - A row stays `running` when the app quit during a turn.
2. **A crashed family restarts on an unrelated refresh.**
   - Accepted, same cause. After a crash, `markSessionInterrupted` marks the thread idle only in main's UI state; the catalog row still says `running`.
   - The next refresh reopens it through `ensureSubscriptionsForSessions`.
3. **The interrupted note is neither serialized nor kept on failure.**
   - Accepted. `run` (`runtime-families.ts` ~355) deletes the marker, then awaits `appendThreadNote`. A second request for the same thread passes the check at once and does not wait for the note.
   - A failed append, including one to a process that died, drops the note for good.
4. **Queued attachments moved to the composer are not saved.**
   - Accepted. `moveQueuedMessagesToDraft` (`app-store.ts` ~5112) sets `composerAttachmentsBySession` directly.
   - Every other path calls `persistComposerAttachments`, which writes the attachment store and `ui-state.json`.
5. **An abnormal exit during a stop skips child cleanup.**
   - Accepted. `handleExit` (~619) ends groups only when `!instance.expected || instance.forced`. A runtime that crashes inside `session_shutdown` after `shutdown` is `expected` and not `forced`, so nobody ends its groups.
   - The exit code is available: `RuntimeClient` passes `{ code, signal }` to `onExit`, and the router ignores it.
6. **An archive whose family's process exits during the catalog read throws.**
   - Accepted. `archived` (~687) reads `family.process` before `await hasUnarchivedThread` and uses it after, without checking it again.
7. **A failed standalone create orphans its process.**
   - Accepted. The `catch` in `createSession` (~294) deletes the temporary family. `shutdownAll` lists processes from `families`, so quit no longer sees that process.
8. **NOTE: New thread during startup.**
   - Accepted. `deriveModelOnboardingState(undefined, ...)` (`model-onboarding.ts`) treats a missing runtime snapshot as "no models", so Start thread is disabled and the copy says to connect a provider.
   - During startup the snapshot is missing only because the workspace runtime is not ready.
9. **NOTE: A slash command during startup.**
   - Accepted, same cause in the renderer: Send and Enter are refused through `requiresModelSelection`.
   - In main, `submitComposerToSession` (`app-store-composer.ts` ~514) resolves slash commands from `sessionCommandsBySession`, which is empty until the session has been opened. So accepting the send alone would not run an extension command.

### Fix plan

**Fix A (findings 1, 2): no refresh or launch ever starts a runtime, and the catalog never keeps a stale "running".**

- Delete `ensureSubscriptionsForSessions` and its call in `refreshState`. A refresh only reads main's catalog. Sessions open only through an action on a thread: selecting it, sending to it, or an agent's or schedule's delivery.
- Add `private async markCatalogIdle(refs: readonly SessionRef[]): Promise<void>` in `app-store.ts`. For each ref whose catalog entry has status `running`, it writes the same entry with `status: "idle"` through `this.catalogStore.sessions.upsertSession`.
- Call it in two places:
  - in `initializeInternal`, before the first `refreshState`, with every catalog row whose status is `running`. No runtime runs at launch, so each such row is stale;
  - in the router's `onProcessLost` for `cause` `crash` or `user`, with the refs that were running. Emit after the write resolves.
- Rule: catalog status `running` is written only by a live runtime. Main resets it when no runtime can be running it.
- Proof: S "The window opens and quits while pi has not started", with a saved running row (changed, below), and R "A crash during a turn", with unrelated actions after the crash (changed, below).

**Fix B (finding 3): the note is the first step of the thread's first request, shared by concurrent requests, and is cleared only after it is saved.**

- Add `readonly noteSaves: Map<string, Promise<void>>` to `Instance`.
- In `run`, for a `ref` whose key is in `family.interrupted`, await `saveNote(family, instance, ref)` before the request. `saveNote` returns `instance.noteSaves.get(key)` if present. Otherwise it creates the promise `instance.client.request("appendThreadNote", [ref, INTERRUPTED_NOTE])`, stores it, and then handles the outcome:
  - on success, deletes the key from `family.interrupted`;
  - on a `RuntimeExitedError`, keeps the marker and rejects. The request fails, as any request to an exited process does, and the next process saves the note;
  - on any other error, logs it, deletes the marker so the thread is not stuck, and resolves;
  - in every case, deletes the key from `noteSaves`.
- Every concurrent request for that thread awaits the same promise, so none reaches the process before the note.
- Proof: R "The note is saved once, before the thread's first request" (changed, below).

**Fix C (finding 4): moved attachments are saved like any composer attachment.**

- In `moveQueuedMessagesToDraft`, after setting `composerAttachmentsBySession`, call `this.persistComposerAttachments(key, next)`, where `next` is the combined list. Do not await it inside the synchronous crash path: attach `.catch(log)`.
- Proof: R "Queued messages go back to the composer and are not sent" (changed, below).

**Fix D (finding 5): an abnormal exit during a stop gets main's child cleanup.**

- Pass the exit info to the router: `onExit: (info) => this.handleExit(family, instance, info)`.
- In `handleExit`: `const lost = !instance.expected || instance.forced || info.code !== 0 || info.signal !== null;`.
- Only a runtime that exits with code 0 has ended its own groups.
- The thread-facing handling is unchanged: an expected exit is still reported as `stop`, and is not counted as a crash.
- Proof: P "A process stops only when its last unarchived thread is archived" (changed, below).

**Fix E (finding 6): `archived` re-reads the process after the await.**

- `const instance = family.process; if (!instance) return; this.stopInstance(instance, STOP_BUDGET_MS);`, after `hasUnarchivedThread`. Remove the `family?.process` part of the first guard.
- Proof: the same changed P scenario.

**Fix F (finding 7): a failed create stops its process instead of forgetting it.**

- In `createSession`'s `catch`: if `temporary.process` exists, call `this.stopInstance(temporary.process, STOP_BUDGET_MS)` and leave the family in `families`. Otherwise delete it as today.
- The empty family stays in the map, with no refs and no process after its exit. That is a few bytes per failed create, and `processes()` lists only families that have a process.
- Proof: new P "A process whose first thread failed to start is still stopped".

**Fix G (NOTEs 8, 9): a missing runtime snapshot means "pi is starting". Actions are accepted and run once it is ready.**

- `deriveModelOnboardingState(undefined, ...)` returns:
  - `waitingForPi: true`, a new field that is `false` otherwise;
  - `requiresModelSelection: false`;
  - `hasSelectableModels: false`;
  - `unselectedModelLabel` and `emptyModelTitle` set to "Starting pi...", with an empty description;
  - no `notice`.

  So Start thread, Send and Enter are no longer refused, and no provider copy shows.

- `NewThreadView` shows the same status line as a thread (`role="status"`, `data-testid="runtime-status"`, text `t("runtime.starting")`) while `modelOnboarding.waitingForPi`, instead of `ModelOnboardingNoticeBanner`.
- In `submitComposerToSession`, when `options.userSubmit` is true and the thread exists, `await store.ensureSessionReady(sessionRef)` before slash commands are resolved. Session commands are then known, and the command runs exactly once. During the await the thread view already shows "Starting pi...".
- The New thread path already waits for its new process inside `createSession`, and shows "Starting pi..." on the New thread surface.
- Known effect: if the snapshot never loads, for example because the workspace runtime is crash-looping, the surfaces show "Starting pi..." and an action fails with its visible error. They no longer show "connect a provider".
- Proof: two new S scenarios (below).

### Spec changes (need the user's approval: the specs are frozen after approval)

The edit guard refused these edits in the review stage, so they are written here word for word for the design stage.

**runtime-status, requirement "The window never waits for pi"**: replace its text with:

> The system SHALL open the window at launch without waiting for any runtime process, and SHALL start no runtime process at launch or on a state refresh. Threads and workspaces SHALL come from main's catalog; a thread it lists as running at launch was interrupted and SHALL be shown idle. Runtime-backed content SHALL show "Starting pi..." until its process is ready. Quitting SHALL work while a runtime has not started.

**Changed S "The window opens and quits while pi has not started"** (same command):

- WHEN: "the app has a saved thread A selected whose catalog entry still says running, as after a quit during A's turn, and it launches with the test start gate holding every runtime process before it is ready"
- THEN: "the window is visible, the sidebar lists A as not running, A's thread view shows "Starting pi...", and Settings shows "Starting pi...""
- AND: unchanged.

**New runtime-status requirement "An action taken while pi starts waits visibly and runs once"**:

> While the runtime that an action needs is starting, the surface it was taken on SHALL show "Starting pi..." instead of any other reason, and SHALL accept the action. The action SHALL run exactly once when the runtime is ready. This covers starting a thread from New thread and sending a message or slash command in a thread.

- **New S "New thread shows Starting pi and starts the thread once pi is ready"**:
  - WHEN a provider and model are configured, the app launches with the test start gate holding every runtime process, and a prompt is typed in New thread
  - THEN New thread shows "Starting pi...", does not show the text "connect a provider", and Start thread is enabled
  - AND after Start thread is clicked and the gate file is removed, exactly one new thread exists and its prompt gets a reply
  - Verified by: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "new thread shows Starting pi and starts the thread once pi is ready"`
- **New S "A slash command sent while pi starts runs once it is ready"**:
  - WHEN a saved thread A's project extension registers a slash command that records each run, the app launches with the test start gate holding every runtime process, and the command is typed in A's composer and sent with Enter
  - THEN while the gate file exists A's thread view shows "Starting pi..." and the command has not run
  - AND after the gate file is removed the command has run exactly once and A's composer is empty
  - Verified by: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a slash command sent while pi starts runs once it is ready"`

**Changed R "A crash during a turn"** (same command): add a second AND before the existing one.

- WHEN and THEN: unchanged.
- New AND: "after thread B of another family is selected and sent a message, and a new thread is started from New thread, the app still reports no runtime process for A's family and the sidebar lists A as not running"
- Last AND: unchanged ("a message sent in A gets a reply, the status disappears, and A's family has a runtime process with a new pid").

**runtime-recovery, requirement "Interrupted turns get one saved note"**: replace its last sentence with:

> A request for that thread SHALL wait until the note is saved, also when several requests arrive together. A note that no process confirmed as saved SHALL be saved by the next process.

**Changed R "The note is saved once, before the thread's first request"** (same command):

- WHEN: "thread A was running when its family's process crashed; two requests for A arrive together and start a new process, which exits before it answers the note; a later request for A starts a third process, which saves the note and then crashes; and a further request for A starts a fourth process"
- THEN: "neither of the two requests reaches the second process before its note, the third process receives the note for A before A's request, and the fourth process receives no note"
- AND: unchanged ("a thread of the family that was not running gets no note").

**runtime-recovery, requirement "Queued messages are never sent again on their own"**: change "and their attachments added to the composer's attachments" to "and their attachments added to the composer's attachments and saved like any composer attachment".

**Changed R "Queued messages go back to the composer and are not sent"** (same command):

- WHEN: "thread A is running a turn, has the draft "draft", and has the queued messages "first" and "second", where "second" carries an image attachment, and A's runtime process crashes"
- THEN: add ", and the composer shows the image attachment".
- New AND, before the existing one: "after the app quits and launches again, A's composer still shows the image attachment". It comes first because the existing AND clears the composer.
- Existing AND (the composer is cleared and "barrier" is sent): unchanged, now last.

**Changed P "A process stops only when its last unarchived thread is archived"** (same command):

- WHEN: "on a test clock a family of a lead and a child is hidden and idle for an hour, then the child is archived, then the lead is archived and its process exits on its own with code 0; a second family is archived whose process does not exit before the bounded wait ends; a third family is archived whose process exits with a non-zero code while it stops; and a fourth family's process exits while main reads the catalog after its last thread's archive"
- THEN: unchanged.
- AND: "main signals none of the first family's process groups, kills the second family's process and ends its process groups only after its bounded wait, and ends the third family's process groups at its exit"
- New AND: "the fourth archive completes without an error and asks no process to stop"

**New P "A process whose first thread failed to start is still stopped"**, under "Family processes start on demand and stop when their task is archived":

- WHEN creating a new standalone thread fails with an error from a process that has started, and the app then quits
- THEN the create rejects with that error, main asks that process to stop, and the process is among those main waits for and kills at quit if it is still alive
- Verified by: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a process whose first thread failed to start is asked to stop and still ended at quit"`

Totals after these changes: 74 scenarios (runtime-processes 46, runtime-status 9, runtime-recovery 19). Section 13 gains these rows:

- "No runtime start at launch or on refresh; stale running shown idle": S "The window opens and quits while pi has not started", R "A crash during a turn";
- "Actions taken while pi starts wait visibly and run once": the two new S scenarios;
- "A failed create's process is stopped": the new P scenario.
