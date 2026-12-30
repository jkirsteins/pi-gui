## Context

A thread is "Working" in the window when its record in main's app state has `status: "running"`. Every Working surface reads that one field:

- header: `apps/desktop/src/features/threads/chat-header-actions.tsx` shows `runningLabel` ("Working for 1m 5s", or "Working..." when `runningSince` is undefined);
- transcript: the `timeline-working` row (`apps/desktop/src/features/conversation/timeline-turns.ts`), labelled the same way;
- composer: the `send` button is "Stop run" while running (`composer-panel.tsx`);
- sidebar: the row's running spinner (`data-sidebar-indicator="running"`).

The status reaches main in two ways:

1. Session events from the driver: `sessionUpdated`, `runCompleted`, `runFailed` and others. `applySessionEventState` (`apps/desktop/electron/conversation/app-store-session-state.ts`) sets the status from each event. `runCompleted` also clears `runningSinceBySession` and adds the "Used N tools" row (`app-store-timeline.ts`).
2. Full rebuilds: `refreshStateNow` (`app-store.ts`) reads the thread list from the catalog, then awaits many steps, then replaces `state.workspaces` with records built by `buildWorkspaceRecords`, whose status comes from the catalog entry. `hydrateSelectedSessionAfterSelection` applies a driver snapshot it read before its awaits. `ensureSessionReady` returns that snapshot only when main opens a thread it was not listening to; otherwise the snapshot is `undefined` and the status is left alone.

The driver marks a session idle only on pi's `agent_settled`. pi publishes `agent_settled` only after every extension's `agent_end`, `agent_before_settle` and `agent_settled` handler finished. A `prompt()` called while `agent_settled` handlers run is deferred until they finish.

## Root cause (acceptance criterion 1)

### The 2026-12-12 occurrence: a stale state refresh overwrote the idle status

Thread 01a269ea-4ebd-77af-b8f9-af26fe654a5b, a lifecycle lead in discuss.

Evidence:

- **E1, session file:** the user message that started the run is at 11:17:27. The final assistant message (stopReason `stop`, text ending "What's next?") is at 11:19:27.076. The next entry is the user's message at 11:20:34.023, whose own timestamp is 11:20:33.795. The next run started at 11:20:33.796 (turn checkpoint), 1 ms after the send, so pi was idle long before.
- **E2, the user's screenshot** (stored in the session file, extracted to a scratch folder): under the final reply it shows "Fork", then "Used 6 tools", then "Working...". The header shows "Working...". The composer shows the Stop button. The sidebar row has a spinner.
  - "Used N tools" is added only by main's `runCompleted` handler (`app-store-timeline.ts`, `summaryLabel`; no other code path makes it). The same handler clears `runningSinceBySession`, and the same `handleSessionEvent` call then sets the status from the `runCompleted` snapshot, which is `idle` (`session-supervisor.ts`, `agent_settled` sets `record.status = "idle"` before it builds the event). So main had applied `runCompleted` and had the thread idle.
  - "Working..." without a duration means `status === "running"` and `runningSince === undefined`. A lost or late push cannot show this: the window's previous state had `runningSince` set (since 11:17:27), so it would show "Working for 2m ...".
  - So after `runCompleted`, something set the status back to `running` without setting `runningSince`. A session event cannot do that: no driver path sends `running` without a `runningRunId` after settle, and a `sessionUpdated` with a `runningRunId` sets `runningSince` again. Only a rebuild from data read earlier can do it: `refreshStateNow` (catalog status, `runningSince` from the now empty map) or `hydrateSelectedSessionAfterSelection` (snapshot status). Hydration applies a snapshot only when main opens a thread it was not listening to. Main was listening to this thread (it was selected and streamed its reply live), so hydration was not the path here. It is the same bug on another path: a thread that runs while main does not listen to it (a worker started by another thread, for example) and ends while the user opens it.
- **E3, the refresh that runs at every send's turn end:** `submitComposerToSession` (`apps/desktop/electron/conversation/app-store-composer.ts`) awaits `sendMessageToSession`, which awaits `driver.sendUserMessage`. The driver awaits `session.prompt()`, which resolves only after the run settled. Then main calls `store.refreshState(...)`. The driver saves the idle status to the catalog in its event queue (`queueDriverEvents`: persist, then emit), which runs behind pi.
- **E4, spike 4** (below): at the moment `driver.sendUserMessage` returned, the catalog still said `running` in both runs. `runCompleted` reached the listener 47 ms later with no load, and 599 ms later when each event took 30 ms to handle.
- **E5, size of the refresh:** the user's catalog holds 356 workspaces and 1352 threads. Between its catalog read and its state write, `refreshStateNow` awaits one `isTaskFolder` file check per workspace in sequence (`pullRequestUnits`), the runtime's model settings, the runtime state of every workspace, and more. A lag probe recording from 2026-12-15 shows about one full refresh per minute next to 130 run ends in 95 minutes, besides the refresh after each send.

Conclusion: the refresh main ran when the 11:17:27 message's turn ended read the thread list while the catalog still said `running` (E3, E4). It then waited on its slow steps (E5). Meanwhile main applied `runCompleted` and showed the thread idle. The refresh then replaced the thread records with the old `running` status and no `runningSince` (E2). Nothing set the status again until the user's next message created a new session event. pi-gui wrote no log, so which exact refresh call did it cannot be proven from outside. The send's own refresh is the most likely, because it starts at exactly that moment. Any other refresh that read the list during the run and finished after it fits too. The fix covers every refresh and the hydration path, so it does not depend on which refresh it was.

Ruled out for this occurrence: a slow end-of-run handler. The turn capture `agent_settled` handler ran 2 ms after the final reply and took 203 ms. The "Used 6 tools" row proves pi had settled and main had applied `runCompleted`. pi-claude-bridge registers no end-of-run handler. The lifecycle `agent_settled` handlers return early in discuss.

### A second, systematic cause: the turn snapshot holds the end of every run

The turn capture extension (`packages/pi-sdk-driver/src/turn-capture.ts`) awaits the closing snapshot in its `agent_settled` handler. In the desktop app that call goes to main's checkpoint store, which waits for its per-checkout queue, captures with a 2 s budget and writes `checkpoints.json`. The desktop backstop is 10 s (`TURN_CAPTURE_BACKSTOP_MS`).

The user's `checkpoints.json` (500 runs from 2026-12-23 to 2026-12-24):

- "after" capture time: median 1300 ms, p90 2198 ms, max 3434 ms; 210 of 500 hit the capture time limit.
- For 469 completed runs whose final reply had stopReason `stop`, final reply to the start of the closing capture: median 0.01 s, p90 0.85 s, max 12.9 s. Adding the capture time (at most 2 s) gives a lower bound for final reply to settle: median 1.36 s, p90 2.2 s, max 14.9 s. 198 of 469 runs (42%) stayed in Working for more than 2 seconds after the final reply.

Spike 1 also shows that pi defers a message sent during a slow `agent_settled` handler until the handler ends. So this snapshot also delays the next message.

## Goals / Non-Goals

**Goals:**

- A finished thread leaves Working in all four surfaces within 2 seconds of the final reply and does not go back.
- pi-gui's turn snapshot no longer holds the run's end or the next message.
- Each slow end-of-run step is logged with its step, its source and its duration, in a file that survives in the release app.

**Non-Goals:**

- How a running turn, Stop and queued messages look and behave while the model or a tool is still working.
- Making third-party extension handlers fast, or hiding them. The thread shows Working while pi really waits, and the log names the handler.
- The lifecycle merge-ready check in monitor (TASK-201) and the pull request push at `agent_end`. Both stay; the log names them when slow.
- Log rotation.

## Decisions

### D1. Main keeps each thread's live status and rebuilds use it

- Add `readonly liveStatusBySession = new Map<string, SessionRecord["status"]>()` to `SessionStateMap` (`apps/desktop/electron/conversation/session-state-map.ts`). Add it to `allSessionKeys()` and delete it in `deleteSession()`. Add `liveStatusOf(key: string): SessionRecord["status"] | undefined`, which returns `this.liveStatusBySession.get(key)` only while `this.sessionSubscriptions.has(key)`, and `undefined` otherwise.
- In `DesktopAppStore.ensureSessionSubscribed`, right before it creates a new subscription, delete the key from `liveStatusBySession`. So the kept status only ever comes from events main got since it last started listening. A thread that ran while main did not listen (for example after `sendUnheard`) has no stale kept status.
- In `app-store-session-state.ts`, export `statusOfEvent(event: SessionDriverEvent): SessionRecord["status"] | undefined`. It returns `event.snapshot.status` for `sessionOpened`, `sessionUpdated` and `runCompleted`, `"failed"` for `runFailed`, `"idle"` for `sessionClosed`, and `undefined` otherwise. `statusForEvent` becomes `statusOfEvent(event) ?? sessionStatus`.
- In `DesktopAppStore.handleSessionEvent`, directly before `this.state = timed(eventTag, applySessionEventState)(...)`, set `liveStatusBySession` for `key` when `statusOfEvent(event)` is defined.
- `refreshStateNow` applies the live status when it writes the state, not when it builds the records (changed in review fix round 1). It builds `workspaces` early and then awaits the runtime several times, so a status read at build time can be old by the time of the write. See `withLiveSessionStatus` in review fix round 1 of `tasks.md`. `buildWorkspaceRecords` keeps the catalog status and takes no live-status argument.
- `syncSelectedSessionHydrationState` passes `status: this.sessionState.liveStatusOf(key)` to `updateSessionRecord`. Its `options.status` already wins over `snapshot.status`.

Why: the thread's own events are the newest source of its status. Main's synthetic status changes (for example the idle event after a runtime loss) also go through `handleSessionEvent`, so they update the map too. A thread main never got an event for keeps the catalog's status, as today. The catalog can be ahead of the map only while an event is in flight, and that event then applies.

Alternatives not taken: making the driver save idle before `prompt()` returns fixes only the send's refresh, not other refreshes that straddle a run's end. Re-reading the catalog at the end of `refreshStateNow` narrows the window but does not close it.

### D2. The turn snapshot at settle is not awaited; the next opening waits for it

In `createTurnCaptureExtension` (`packages/pi-sdk-driver/src/turn-capture.ts`):

- Add `let closing: Promise<unknown> | undefined;` next to `active`.
- The `agent_settled` handler becomes synchronous: take `current = active`, set `active = undefined`, and when `current` is set, assign `closing = capture(ctx, current, { closing: close(ctx, current, "settled") }, false)`. Do not await it. Add one comment line: pi waits for this handler before it reports the run settled and before it starts a message sent meanwhile.
- The `agent_start` handler keeps `if (active) return;` first. Then it runs `await closing;` before `open(...)`.
- The `session_shutdown` handler runs `await closing;` first, then its current body.

Why: `capture` calls the observer in a microtask that is queued before the handler returns, so the boundary call is sent to main before pi publishes `agent_settled` and before the driver sends `runCompleted`. Main's checkpoint store registers the boundary in `recordBoundary` and every lookup (`list`, `resolve`, `listTurns`) awaits the in-flight boundary of the task, so the changes card still sees the closing snapshot. The store resolves each boundary's checkout with an async `realpath`, so it does not order two calls by itself. The `await closing` in `agent_start` keeps the closing before the next opening. The new run starts at once; only its opening snapshot waits for the rest of the closing snapshot, at most the capture budget, and only when the user sends within that time.

### D3. The driver times every end-of-run extension handler

- New `packages/session-driver/src/end-of-run.ts`, exported from `packages/session-driver/src/index.ts`:
  - `export const SLOW_END_OF_RUN_STEP_MS = 500;`
  - `export interface SlowEndOfRunStep { readonly sessionRef: SessionRef; readonly step: string; readonly source: string; readonly durationMs: number }`
- New `packages/pi-sdk-driver/src/compat/pi-end-of-run-timing.ts`:
  - `export function timeEndOfRunHandlers(session: AgentSession, report: (timing: { step: "agent_end" | "agent_before_settle" | "agent_settled"; source: string; durationMs: number }) => void): void`
  - It reads `session.resourceLoader.getExtensions().extensions`. It skips extensions already in a module-level `WeakSet<object>` and adds the others. For each of the three events, it replaces each entry of `extension.handlers.get(event)` in place with `async (event, ctx) => { const started = performance.now(); try { return await handler(event, ctx); } finally { const durationMs = Math.round(performance.now() - started); if (durationMs >= SLOW_END_OF_RUN_STEP_MS) report({ step, source: extension.path, durationMs }); } }`.
  - One comment line on the function: pi runs extension handlers from these public `handlers` lists and gives no per-handler timing.
- `PiSdkDriverOptions` (`session-supervisor.ts`) gets `readonly onSlowEndOfRunStep?: (step: SlowEndOfRunStep) => void;` next to `onTurnCaptureBoundary`, stored the same way.
- When `onSlowEndOfRunStep` is set, call `timeEndOfRunHandlers(session, (timing) => this.onSlowEndOfRunStep?.({ ...timing, sessionRef: { ...record.ref } }))` in `rebindRuntimeSession` right after `installStepEnd(...)`, and in `runReload` right after `await this.requireSession(record).reload();`. A reload creates new extension objects (spike 3), so both places are needed.
- `apps/desktop/electron/runtime/runtime-entry.ts` passes `onSlowEndOfRunStep: (step) => services.notifyMain("endOfRun.slowStep", [step])` to `new PiSdkDriver({...})`.
- `apps/desktop/electron/runtime/main-host-handlers.ts`: new option `readonly recordSlowEndOfRunStep: (step: SlowEndOfRunStep) => void;` and handler `"endOfRun.slowStep": ([step]) => options.recordSlowEndOfRunStep(step as SlowEndOfRunStep)`.

Why per handler and not per phase: the next occurrence must name the step. The driver sees no event between pi's `agent_end` and `agent_settled`, so phase timing could not tell a slow `agent_before_settle` from a slow `agent_settled` handler, nor which extension.

### D4. Main times the run end it publishes

In `DesktopAppStore.handleSessionEvent`, in the `finally` block, after `const snapshot = this.emit();` in the branch that does not defer: when `event.type` is `runCompleted` or `runFailed`, compute `const durationMs = Date.now() - Date.parse(event.timestamp)`. When it is at least `SLOW_END_OF_RUN_STEP_MS`, call `this.recordEndOfRunStep?.({ sessionRef: event.sessionRef, step: "window-state", source: "main", durationMs })`. The driver sets `event.timestamp` when pi publishes `agent_settled`, so the duration covers the driver's queue, the runtime-to-main channel, main's per-session event queue and main's work before it publishes. `DesktopAppStoreOptions` gets `readonly recordEndOfRunStep?: (step: SlowEndOfRunStep) => void;`.

### D5. One log file, written by main

New `apps/desktop/electron/diagnostics/end-of-run-log.ts`:

- `export const END_OF_RUN_LOG_FILE = "end-of-run.jsonl";`
- `export class EndOfRunLog { constructor(userDataDir: string); record(step: SlowEndOfRunStep): void }`. The file is `join(userDataDir, "logs", END_OF_RUN_LOG_FILE)`.
- `record` builds `{ at: new Date().toISOString(), workspaceId, sessionId, step, source, durationMs }`, prints `console.warn("[pi-gui] slow end-of-run step", line)`, and appends `JSON.stringify(...) + "\n"` through a promise chain: `mkdir(dir, { recursive: true })` then `appendFile`. A failed write logs a warning and does not break the chain.
- `main.ts` creates one `EndOfRunLog` with `configuredUserDataDir`. It passes `recordSlowEndOfRunStep: (step) => endOfRunLog.record(step)` to `createMainHostHandlers` and `recordEndOfRunStep: (step) => endOfRunLog.record(step)` to the `DesktopAppStore` options.

### D6. Test hooks for a held state refresh

- `DesktopAppStore` (`app-store.ts`): `private stateRefreshHold: { promise: Promise<void>; release: () => void; waiting: number } | undefined`, and three methods: `holdStateRefreshesForTest(): void` creates it; `stateRefreshHeldForTest(): boolean` returns `(this.stateRefreshHold?.waiting ?? 0) > 0`; `releaseStateRefreshesForTest(): void` resolves it and sets it to `undefined`.
- In `refreshStateNow`, the hold sits right before the live status is applied and the state is written, after the refresh's last `await` (moved there in review fix round 1).
- The late-run-end test synchronizes on pi's settle point, not on main. While main holds one event, the runtime sends the thread's later events only after main handled it, so main cannot see the run's end event. A project extension's `agent_settled` handler writes a marker file instead: pi awaits its `agent_settled` handlers and then publishes `agent_settled`, and the driver stamps the run's end event there, with no await in between (review fix round 1).
- The same for selected-thread hydration: `private selectionHydrationHold` of the same shape, with `holdSelectionHydrationsForTest()`, `selectionHydrationHeldForTest()` and `releaseSelectionHydrationsForTest()`. In `hydrateSelectedSessionAfterSelection`, right after the first `await Promise.all([...])` and before the first `isCurrentSelectionEpoch` check: `const hold = this.selectionHydrationHold; if (hold) { hold.waiting += 1; await hold.promise; }`.
- `main.ts` test hooks: `holdStateRefreshes`, `stateRefreshHeld`, `releaseStateRefreshes`, `holdSelectionHydrations`, `selectionHydrationHeld`, `releaseSelectionHydrations`, next to `holdSessionEvents`.

### D7. Tests

- `apps/desktop/tests/core/run-end.spec.ts` holds the three core scenarios. Rig: `startScriptedOpenAiServer`, `seedScriptedModelAgentDir`, `makeWorkspace`, `launchDesktop`, `createNamedThread`, as in `apps/desktop/tests/core/thread-stop.spec.ts`. A held reply is `{ stream: ["Done.", " What's next?"], intervalMs: 10, finish: release.promise }`. Answer title requests with `{ text: "Thread title" }`. Read the log at `join(userDataDir, "logs", "end-of-run.jsonl")`. Call test hooks through `harness.electronApp.evaluate` on `globalThis.__PI_APP_TEST_HOOKS`, as the helpers in `apps/desktop/tests/helpers/electron-app.ts` do. Use `waitForRendererToApplyReplies` after releasing the refresh or the hydration.
- The hydration scenario follows `apps/desktop/tests/core/phone-start-live.spec.ts` ("opening a thread the desktop missed ...") for `sendUnheard`. Its first reply is `{ tool: "bash", args: { command: "echo hi" }, hold: release.promise }`; answer the request that carries the tool result with `{ text: "Done. What's next?" }`. The tool runs only after the reply is released, when main listens again, so main counts it and `runCompleted` adds "Used 1 tool". That row is the proof that main applied `runCompleted`. Select the row with `clickSession`, not `selectSession`, because the hydration is held. Read main's transcript with `getSelectedTranscript`.
- For the log scenario use `writeProjectExtension(workspacePath, "slow-end-of-run.ts", ...)` with `export default function (pi) { const wait = () => new Promise((resolve) => setTimeout(resolve, 600)); pi.on("agent_end", async () => { await wait(); }); pi.on("agent_before_settle", async () => { await wait(); }); pi.on("agent_settled", async () => { await wait(); }); }`. Each handler returns nothing, so `agent_before_settle` asks for no continuation.
- The driver scenario is a new test in `packages/pi-sdk-driver/test/turn-capture.test.mts`, on that file's existing setup. Add the `before_agent_start` recorder as an extra extension factory.

## Spikes and assumptions

All spikes ran in `/tmp/t345-spike` against the primary checkout's built driver and pi 1.8.0, with `PI_GUI_PROCESS_ROLE` unset.

- **Spike 1, the settle mechanism:** an extension whose `agent_settled` handler waits 1500 ms and, at its start, sends a second prompt through the driver. Result: the driver's `runCompleted` came 1.5 s after the final reply. The second run's `before_agent_start` fired only when the handler ended (1694 ms vs 191 ms). Confirms that a slow `agent_settled` handler holds both the idle state and the next message.
- **Spike 2, wrapping handlers through the public loader:** replacing entries of `extension.handlers.get("agent_settled")` from `session.resourceLoader.getExtensions().extensions` reached the handler pi runs. The wrapper measured 1503 ms for the 1500 ms handler. Inline extensions are named like `<inline:3>`; named built-ins keep their name.
- **Spike 3, reload and boundary results:** a wrapped `agent_before_settle` handler that returns `{ entries: [custom_message], continue: true }` still made pi continue (2 model calls). After `session.reload()`, the loader returned new extension objects; wrapping again worked and reported the slow handler again.
- **Spike 4, catalog status when the send returns:** with a listener that takes 0 ms and then 30 ms per event, right after `driver.sendUserMessage` returned: pi `isStreaming` false, catalog status `running`, last app status `running`. `runCompleted` arrived 47 ms and 599 ms later; the catalog said `idle` by then.
- **Data:** the turn checkpoint numbers and the lag probe numbers above come from the user's `~/Library/Application Support/pi/turn-checkpoints/checkpoints.json` and `lag-probe/2026-12-15T15-47-07-38112.jsonl`. The 2026-12-12 checkpoint record has since been pruned; its numbers come from TASK-345's description.
- **Assumption checked in code:** the renderer applies every state push while an action is pending (`desktop-app-state.ts`, `onStateChanged`), and no optimistic patch forces `running`. So the first scenario's checks before the refresh is released see main's state.

## Risks / Trade-offs

- The opening snapshot of a message sent within about 2 s of the final reply waits for the rest of the closing snapshot. The run shows Working in that time, so nothing is hidden. Making them share one snapshot would remove the wait but is more change than this task needs.
- The handler timing replaces entries in pi's `handlers` lists. The `Extension.handlers` field is public in pi's types, and pi reads the lists at each emit. A pi update that copies handlers at load would stop the timing silently; the log scenario would then fail.
- A monitor-stage lead can still stay in Working for as long as its `gh pr view` check takes, until TASK-201 lands. The log names it.
- `end-of-run.jsonl` has no rotation. One line is about 200 bytes and is written only for slow steps.

## Review bar

The scenario checks prove:

- the main status logic on the real Electron surface: after a run ends, neither a refresh that read the thread list during the run nor the hydration of a thread opened during its run brings back the header label, the transcript row, the Stop button or the sidebar spinner, and the thread leaves Working within 2 seconds;
- the order and timing of the turn snapshot at the driver level with real pi: the closing snapshot does not hold `runCompleted` or the next run's start, and the boundaries reach the observer in order;
- the log lines for slow `agent_end`, `agent_before_settle` and `agent_settled` handlers and for a late run end, end to end into the file, and that no line is under 500 ms.

They leave out (accepted risks):

- the real checkpoint store's timing; the driver test uses a fake observer;
- the handler timing after an extension reload (spike 3 shows it works; no scenario reloads);
- the time from main's push to the window painting it;
- the visual look of the four surfaces; only their presence or absence is checked;
- real-provider runs and the release build.
