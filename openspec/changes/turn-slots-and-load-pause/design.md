# Design

## Context

A turn starts in one of these ways today:

1. **The user's send.** `submitComposerToSession` with `userSubmit: true` calls `sendMessageToSession` -> `driver.sendUserMessage` when the thread is idle, or queues the message when it runs. A new thread from New thread also goes through `sendMessageToSession` (`app-store-worktree.ts`).
2. **Main-originated agent starts.** `create_child_thread` and `send_message_to_thread` call `submitComposerToSession` without `userSubmit` (or `deliverBackgroundInstruction` for a thread outside the caller's listing). Child completion notices and scheduled tasks call `deliverBackgroundInstruction`. When the target is idle, both call `driver.sendUserMessage` at once. When it runs, both queue the message.
3. **Queued starts in the driver.** `SessionSupervisor.startQueuedMessageWhenIdle` (`packages/pi-sdk-driver/src/session-supervisor.ts`) starts the first queued message when an idle session has queued messages. Epic workflows always queue (`deliver` uses `alwaysQueue: true`), so every workflow start goes through this path. It also starts messages queued in the moment a turn ends, and shell commands queued behind a turn.
4. **Extension-triggered turns.** An extension calls `pi.sendMessage(..., { triggerTurn: true })`. pi starts the run itself (spike 4).

Paths 1 to 3 cross the driver's API, so pi-gui can hold them. Path 4 cannot be held without forking pi.

## Goals and non-goals

Goals: a global limit on running turns; agent starts over the limit wait visibly; waiting for the user frees a slot; an optional load pause that holds only low-priority starts; manual resume; settings; deterministic checks; the smallest change that meets the backlog task's acceptance criteria.

Non-goals: memory pressure, suspending processes, changing the runtime process model, interrupting a running turn, holding extension-triggered turns, a second load level for leads and implementers (the user chose the turn limit as their only brake).

## The two layers

The design keeps two layers apart, so each can be reasoned about alone.

**Layer 1: the thread.** This is everything that exists today and that this change does not alter:

- the thread's status (`SessionRecord.status`: idle, running, failed), which the driver reports;
- its queue (the driver's `queuedMessages`, mirrored in main as `queuedComposerMessagesBySession` and shown above the composer);
- its transcript;
- its delivery path: `sendUserMessage` for an idle thread, the queue for a running one, and pi's own steer and follow-up delivery inside a run.

A thread has two moments where it would start a turn. Call them its **ticks**: (a) main is about to hand a message to an idle thread (`sendMessageToSession` from an agent path, or the idle branch of `deliverBackgroundInstruction`), and (b) the driver is about to start a queued message in an idle session (`startQueuedMessageWhenIdle`). Layer 1 knows nothing about slots or load.

**Layer 2: the turn gate.** A new owner `TurnGate` in main (`apps/desktop/electron/turn-gate/turn-gate.ts`). At each tick of an agent-started turn, layer 1 asks the gate and waits for its answer. The gate:

- keeps a list of start requests (thread, who starts it, order, priority, whether the thread was viewed when it asked);
- reads facts about the threads (running, open dialog, selected in a visible window, child role) and the load level, and never writes them;
- decides per request: grant now, or hold with the reason `"slot"` or `"load"`;
- publishes its view as `SessionRecord.turnWait`, a separate field next to `status`. The sidebar mark and the thread header read `turnWait`. `status` is never set to anything new.

So a held thread still looks to itself like a thread with work to start: its message is still on its way in the delivery path, it is not in the queue and not in the transcript yet. Pausing changes nothing in layer 1. "Resume anyway" and a freed slot only open the gate; the tick then goes on exactly as it does today.

### Where a held main-originated start waits

The first draft put a refused main-originated start into the thread's queue. That changes layer 1: the message appears as a queued message above the composer, Stop and a runtime crash treat it as a queued message (Stop clears it; a crash moves it into the draft), and the user can edit or remove it. This design instead keeps the start pending at the gate: the delivering code (`submitComposerToSession` or `deliverBackgroundInstruction`) awaits the gate before it touches the thread. The thread's status, queue and delivery path stay as they are, and the message enters the thread only when the gate opens, through the same code as today.

What that costs, and how it is handled:

- **Callers inside a turn must not wait.** `create_child_thread` and `send_message_to_thread` run inside the caller's turn. They pass an `onHeld` callback down with the delivery. The gate decides synchronously when the request is made; when it holds the start, `onHeld` runs at once and the tool returns `waiting`, while the delivery goes on waiting in main (Decision 6).
- **Orchestration must see the pending start.** A child whose brief waits at the gate is idle in layer 1 with an empty queue. Two orchestration rules read layer 1 to decide whether a child's work is pending: the completion notice (`checkChildNotice`) and the archive check (`toOrchestrationStatus`, used by `busyChildReason`). Both also ask the gate (`turnStartPending`), so a waiting child gets no early notice and cannot be archived by an agent. They read layer 2; they write nothing to layer 1.
- **Quit.** A start pending at the gate lives in main's memory, so quitting drops it. A queued message is no safer today: the driver creates every session record with an empty queue (`queuedMessages: []` in `session-supervisor.ts`), so queued messages do not survive a restart either. Child notices are owed in persisted `noticeDue` records and are sent again after a restart (`reportInterruptedChildRuns`) as today.
- **Runtime crash.** A pending start has not reached the runtime process, so a crash does not touch it. When the gate opens, the delivery starts a new process as any request does.

Workflow messages and messages queued for a running thread are in the thread's queue already (layer 1, unchanged). For those, the gate sits at tick (b): the driver asks the gate before it starts the first queued message.

## Decisions

### 1. Gate points

- **Tick (a), in main.** In `app-store-composer.ts`, an agent start to an idle thread awaits `passTurnGate(sessionRef, starter, onHeld)` (Decision 9) before it sends. User starts skip it.
- **Tick (b), in the driver.** The driver asks main through a new driver option before a queued start (Decision 8). The runtime process forwards the question to main as a host call `turnGate.acquire`, which main answers when the gate grants.

Rejected alternatives:

- Queue a held main-originated start: changes layer 1 (see above).
- Gate only in main: misses tick (b), which every workflow start and every post-turn queued start uses.
- Move queued starts from the driver into main: the driver's queued-start logic is interleaved with pi's own queue, reloads and archive guards (`changeQueue`, `settleReloadsBeforeSend`, `refusedWhileArchived`). Moving it would duplicate that logic across the process boundary.

### 2. Who holds a slot

`used` is the number of threads in the union of:

- threads whose `SessionRecord.status` is `"running"` and whose `extensionUiBySession` entry has no pending dialog;
- threads with a reservation.

A grant makes a reservation. It ends when the gate sees the thread running (from then on the running status counts), when `release(key)` is called (a granted start that did not start), or when the thread's runtime process is lost (`onProcessLost` in `app-store.ts`). A thread counted twice counts once.

Any pending dialog counts as waiting for the user: questions, text prompts, and an epic workflow lead's `ask_user` question, which sits in the lead's own `pendingDialogs` (`workflow-cards.ts`, `isWorkflowQuestion`). When the dialog closes, the turn goes on at once and counts again, even if that puts `used` above the limit. A running turn is never held.

A user's send to an idle thread does not pass the gate and makes no reservation. It counts once the thread runs.

### 3. Starters and priority

Each request has a starter: `"user"`, `"agent"` or `"schedule"`.

- `submitComposerToSession` with `userSubmit: true`, the window IPC `sendChildThreadFollowUp` and "Resume anyway" are user actions. A user send never asks the gate.
- `submitComposerToSession` without `userSubmit` is `"agent"`.
- `deliverBackgroundInstruction` takes a new option `startedBy?: "agent" | "schedule"` (default `"agent"`). The scheduled-task owner's binding in `app-store.ts` passes `"schedule"`.

A driver request (tick b) names the queued message's id. Main maps ids to starters: `gate.noteQueued(messageId, starter)` is called where main hands a queued message to the driver: in `queueForRunningTurn` (`"user"` when `userSubmit`, else `"agent"`) and in the queue branch of `deliverBackgroundInstruction` (its `startedBy`). The map keeps the newest 1,000 ids. An unknown id (for example a workflow message) counts as `"agent"`.

Priority of a request: `"user"` for a user starter or after "Resume anyway"; `"low"` for a `"schedule"` starter or when the thread is a low-priority child; `"normal"` otherwise. A thread is a low-priority child when `state.orchestrationChildren` has a record for it whose `goal`'s first line, with leading `>`, `*`, `_`, backtick, `#`, `-` and spaces stripped, matches `/^Role:\s*(reviewer|babysitter)\b/i`. This mirrors `parseBrief` in `plugins/lifecycle/src/roles.ts`, which main cannot import.

### 4. The gate's requests and the grant walk

`TurnGate` is pure TypeScript with no Electron import, so unit tests construct it with fake facts. API:

```ts
interface TurnGateFacts {
  isRunning(key: string): boolean;
  hasOpenDialog(key: string): boolean;
  isViewed(key: string): boolean;
  isLowPriorityChild(key: string): boolean;
  runningKeys(): Iterable<string>;
}
class TurnGate {
  constructor(facts: TurnGateFacts, onChange: () => void);
  /** Tick (a). Decides at once; `held` is true when the start must wait. */
  request(key: string, starter: "agent" | "schedule"): { held: boolean; ready: Promise<void> };
  /** Tick (b), from the driver. */
  acquire(key: string, messageId: string, signal: AbortSignal): Promise<void>;
  release(key: string): void;
  resume(key: string): void;
  noteQueued(messageId: string, starter: "user" | "agent" | "schedule"): void;
  pending(key: string): boolean;
  waitReason(key: string): "slot" | "load" | undefined;
  setSettings(settings: TurnSlotSettings): void;
  setLoadHigh(high: boolean): void;
  update(): void;
}
```

Each request records its thread key, its source (`"main"` or `"driver"`), its creation order, its priority and `exempt` (the thread is viewed at creation, Decision 7). `acquire`'s signal aborting removes the request and rejects with an abort error.

The grant walk runs in `request`, in `acquire` and in `update()`. `update()` first ends reservations of threads seen running. Then it walks the requests in creation order, and only the first request of each thread is decided:

1. The thread runs: a main request resolves without a slot (a message to a running thread is no turn start; the delivery code then takes today's running path). A driver request is skipped; the driver withdraws it itself (Decision 8), so the gate never settles a request the driver still awaits.
2. The thread has a reservation: the request waits with no reason. It is decided once the thread runs.
3. Held by the load: the load is high, the request is not `exempt` and its priority is `"low"`. The thread gets the reason `"load"`.
4. Granted when its priority is `"user"`, the limit is off, or `used < limit`. The grant resolves the request, removes it, makes a reservation and adds 1 to `used`.
5. Otherwise the thread gets the reason `"slot"`.

Later requests of the same thread wait behind the first and are decided in a later walk. So a thread's messages keep their order: the first opens the turn, and the next ones pass under rule 1 once the thread runs and go into its queue through today's running path.

`resume(key)` sets the priority of every request of the thread to `"user"` and runs `update()`. With no request for the thread it does nothing: the button shows only while one exists.

`setLoadHigh`, `request` (when held), `acquire` (when held), `release`, `resume` and `setSettings` call `onChange`, which is the store's `emit()`. `update()` runs at the start of every `DesktopAppStore.emit()`, so every fact change (session events, dialogs, selection) reaches the gate.

`waitReason(key)` is the reason of the thread's first request, when the thread neither runs nor has a reservation. In `emit()`, next to `withRuntimeStatus`, a projection `withTurnWait` sets `SessionRecord.turnWait` for each thread with a reason and removes it from the others. It replaces only the session objects whose value changes, so other rows keep their identity (render-scope spec).

### 5. The load monitor

`LoadMonitor` in `apps/desktop/electron/turn-gate/load-monitor.ts`:

- Constructor options: `readLoad(): { loadAverage: number; cores: number }`, `now(): number` (ms), `timers: { setInterval, clearInterval }`, `sampleEveryMs: number | undefined`, `onChange(high: boolean)`.
- `configure(settings)`: with the load pause on and `sampleEveryMs` set, it starts the interval and samples at once. With the load pause off, it stops the interval, forgets its history and sets the load to normal.
- `sample()`: `feed(loadAverage / cores, now())`.
- `feed(perCore, atMs)`: applies the rules below and calls `onChange` when the state changes.

Rules for a reading `L` at `t`, with `H` = "Pause above", `R` = "Resume below", `D` = "Resume after" in ms:

1. Track `belowResumeSince`: the time of the first reading of the current unbroken run of readings with `L < R`, else undefined.
2. If `L >= H`, the load is high.
3. If the load is high and `belowResumeSince` is set and `t - belowResumeSince >= D`, the load is normal.

Production: `readLoad` is `{ loadAverage: os.loadavg()[0], cores: os.cpus().length }`, `now` is `performance.now`, `sampleEveryMs` is 5000. In test mode (`PI_APP_TEST_MODE` set) `sampleEveryMs` is undefined, so no real reading happens, and `__PI_APP_TEST_HOOKS.feedTurnLoad(perCore, atMs)` calls `feed`. On Windows Node reports a load average of 0, so the load pause never holds anything there; the Settings page says the load pause works on macOS and Linux.

### 6. Agent tools never wait in a turn for the gate

`launchPromptDelivery` in `app-store-orchestration.ts` waits up to 10 s for the target to start. Under the gate, that would be a turn waiting in-turn for a turn that waits for a slot. So its `deliver` argument becomes `(onHeld: () => void) => Promise<unknown>`, and it calls `deliver(() => finish("waiting"))`. The three `deliver` closures (`createChildThreadRecord` and the two in `sendMessageToThreadToolResult`) pass `onHeld` on to `submitComposerToSession` or `deliverBackgroundInstruction`. After `finish("waiting")`, the delivery keeps waiting in main; a later failure is reported in the target thread (the existing `withSessionError` path), not to the finished tool call.

The type `CreatedChildThreadResult["deliveryStatus"]` and `CreateChildThreadToolDetails["deliveryStatus"]` (`orchestration-runtime.ts`) gain `"waiting"`. `SendMessageToThreadToolDetails["status"]` gains `"waiting"`, set when `launchPromptDelivery` returned `"waiting"`.

Tool text: `formatCreateChildThreadResult` prints `initialPrompt: waiting`. `formatSendMessageToThreadResult` prints `Waiting to send message to thread <id>` for `"waiting"`. Both then add the line `The thread waits for a free turn slot or for the machine load to drop. It starts on its own; do not wait for it in this turn.`

`checkChildNotice` treats `store.turnStartPending(ref)` like a non-empty queue: the run counts as seen and not ended. `toOrchestrationStatus` returns `"waiting"` when `turnStartPending(ref)` is true, so `busyChildReason` refuses to archive such a child.

### 7. Viewed threads

A thread is viewed when it is the selected thread, with `activeView` `"threads"`, of an open window that is not minimized and is visible (`isSessionVisibleInWindow` in `session-visibility.ts`). `WindowOwner` gets `visibleSelectedThreads(): ReadonlySet<string>`, and `main.ts` hands it to the store (`store.setViewedThreads(() => windowOwner.visibleSelectedThreads())`).

The exemption is decided when a request is created. A thread that was already held when the user opens it stays held, and its header shows "Paused - high load" with "Resume anyway" (the user confirmed this). The limit applies to viewed threads too; only the user's own sends and "Resume anyway" skip it.

### 8. Driver changes (tick b)

`PiSdkDriverOptions` gains:

```ts
/** Asked before a queued message starts a turn in an idle session. */
readonly queuedStartGate?: {
  acquire(request: { sessionRef: SessionRef; messageId: string }, signal: AbortSignal): Promise<void>;
  /** A granted start that did not start a turn. */
  release(sessionRef: SessionRef): void;
};
```

`ManagedSessionRecord` gains `queuedStartWait?: AbortController`.

In `startQueuedMessageWhenIdle`, inside the `eventQueue.then` callback, after `settleReloadsBeforeSend`:

1. When the gate is set, pick the message that would start: none when `queuedStartFailed`, `isRecordBusy(record)`, `archivedAt`, `reloadPending` or `reloadInFlight`; else the first steer in `heldByPi(record.queuedMessages)`, else `record.queuedMessages[0]`. When there is none, return.
2. Create the controller, store it in `record.queuedStartWait`, and `await gate.acquire({ sessionRef: record.ref, messageId }, signal)`. On rejection with the signal aborted, return (start nothing). On any other rejection, log a warning and go on (fail open, so a gate fault never freezes a queue). Clear `record.queuedStartWait` in `finally`.
3. Run the existing `changeQueue` step. When it starts nothing (`!first || !sent`), or the start fails before pi takes the message (the existing `neverStarted` branch), call `gate.release(record.ref)`.

Abort `record.queuedStartWait` (and clear it) in: `replaceQueuedMessages` when the queue is empty after the change; `cancelCurrentRun`; `sendUserMessage` before `sendReadyMessage`; `archiveSession` and `archiveSessionIfIdle`; and where a session record closes. After an abort the existing `.finally` reschedules only on a recheck, and step 1 then finds nothing to start while the session is busy; `whenIdle` asks again after the turn.

The waiting does not change the session: its status stays idle and its queue stays as it is. The queued messages sit in pi's own queue (`queueWithPi` -> `session.followUp`, which only enqueues when idle). If the user sends a message meanwhile, pi runs the user's message first and then delivers the queued messages as follow-ups in the same run (spike 3). No message is lost or sent twice.

`runtime-entry.ts` passes:

```ts
queuedStartGate: {
  acquire: async (request, signal) => {
    await services.callMain("turnGate.acquire", [request], { signal });
  },
  release: (sessionRef) => services.notifyMain("turnGate.release", [sessionRef]),
},
```

`createMainHostHandlers` gains the option `turnGate: { acquire(request, signal): Promise<void>; release(ref): void }` and the handlers `"turnGate.acquire"` and `"turnGate.release"`. Main aborts pending host calls when a runtime exits (`RuntimeClient.handleExit`), which removes that family's driver requests.

### 9. Composer changes (tick a)

`ComposerStore` in `app-store-composer.ts` gains `passTurnGate(sessionRef, starter, onHeld?): Promise<void>`, `releaseTurn(sessionRef): void` and `noteQueuedTurn(messageId, starter): void`, bound in `app-store.ts`. `passTurnGate` calls `gate.request`, calls `onHeld` when `held` is true, and awaits `ready`.

- `submitComposerToSession`: new option `onHeld?: () => void`. Make `isRunning` a `let`. When `options.userSubmit !== true`, the thread is not running and there is no runtime slash command, `await store.passTurnGate(sessionRef, "agent", options.onHeld)` and then read `isRunning` again from `sessionFromState`. Everything after that is today's code. In `queueForRunningTurn`, call `noteQueuedTurn(nextMessage.id, userSubmit ? "user" : "agent")` before `replaceQueuedMessages`.
- `deliverBackgroundInstruction`: new options `startedBy` and `onHeld`. When the thread is not running and `alwaysQueue` is not set, `await store.passTurnGate(sessionRef, startedBy, options.onHeld)` and read the session again. Then today's code: the queue branch when it now runs, else the direct send. In the queue branch, call `noteQueuedTurn(nextMessage.id, startedBy)` before `replaceQueuedMessages`.
- When `driver.sendUserMessage` throws in either agent path, call `releaseTurn(sessionRef)` before rethrowing. It does nothing without a reservation.

### 10. Contracts, IPC, UI and persistence

- `apps/desktop/contracts/desktop-state.ts`: `SessionRecord.turnWait?: "slot" | "load"`. `TurnSlotSettings { capEnabled: boolean; cap: number; loadPauseEnabled: boolean; pauseAbove: number; resumeBelow: number; resumeAfterSeconds: number }`, `DEFAULT_TURN_SLOT_SETTINGS` (`true`, 5, `false`, 2.0, 1.5, 60), `validateTurnSlotSettings(value): string | undefined` (returns the message, for example "Resume below must be lower than Pause above"; ranges: `cap` a whole number from 1 to 50, `pauseAbove` and `resumeBelow` from 0.1 to 100, `resumeBelow < pauseAbove`, `resumeAfterSeconds` a whole number from 0 to 3600), and `DesktopAppState.turnSlotSettings`.
- IPC (`contracts/ipc.ts`, preload, `register-desktop-ipc.ts`, `request-validation.ts`): `setTurnSlotSettings(settings: Partial<TurnSlotSettings>): Promise<DesktopAppState>`. `expectTurnSlotSettings` in `request-validation.ts` accepts any subset of the six fields, refuses a field of the wrong type, and ignores other fields. Main merges the given fields onto its own current settings, validates the result with `validateTurnSlotSettings`, and refuses it as a whole when invalid. Sending only the changed fields means an older copy of the settings in the window can never undo another change; a full object still works and `resumeThreadTurn(target: WorkspaceSessionTarget): Promise<DesktopAppState>`.
- Persistence: `ui-state.json` gets an optional `turnSlots` object with the six fields, decoded strictly in `app-store-persistence.ts` like `notificationPreferences`. The UI-state version stays 19, because the field is optional.
- Sidebar (`thread-groups.ts`, `sidebar.tsx`): `ThreadIndicator` gains `"slot"` and `"paused"`. Order: waiting for the user, nested waiting, running, then `turnWait` (`"slot"`, or `"paused"` for `"load"`), then ready, nested running, failed, unseen. The mark is a `session-row__status--slot` or `session-row__status--paused` span with `title` "Waiting for a free slot" or "Paused - high load".
- Thread header: a `TurnWaitChip` rendered first among the `Topbar` children in `App.tsx` for the selected thread when its `turnWait` is set: `data-testid="turn-wait"`, `data-reason` `"slot"` or `"load"`, the text, and a button "Resume anyway" (`data-testid="turn-wait-resume"`) that calls `resumeThreadTurn`.
- Settings: a page `turns` ("Agent turns") in the app group of `SETTINGS_SECTIONS`, with the rows from the spec. Number fields save on blur and on Enter. Each save sends only the field that changed, and the page sends its saves one after another, each after the previous one has been answered. A state push does not reset the field the user is typing in. An invalid value shows the message from `validateTurnSlotSettings` under the field and is not sent.
- Strings go into `apps/desktop/src/i18n/messages/en.ts` under `turnSlots.*` and `settings.turns.*`.

## Deadlock check

The risk: a turn holds a slot while it waits inside the turn for another thread that waits at the gate. What was checked:

- `grep` for in-turn waits in `apps/desktop/electron/orchestration`, `workflows`, `scheduled-tasks` and `plugins/lifecycle` (`waitFor`, `new Promise`, `setTimeout`, `ctx.ui.*`). The only wait on another thread is `launchPromptDelivery` (up to 10 s for the target to start). Decision 6 removes it under the gate: the tool returns at once with `"waiting"`.
- `set_stage` runs the gate scripts and the gate model in-turn (`scriptGate`, `gateAgent` in `lifecycle.ts`). `gateAgent` calls `ctx.modelRegistry.complete` directly. It starts no thread, so it waits on no slot.
- `ask_user`, the approval cards and the epic plan cards (`ctx.ui.confirm` and `ctx.ui.select` in `lifecycle.ts` and `workflow-runtime.ts`) are dialogs of the asking thread itself. Decision 2 frees the slot while they are open. So a subtask lead in `ask_user` does not block the workflow thread that must answer it.
- `answer_subtask_question` answers a dialog of another thread and does not wait for that thread.
- A child completion notice and a scheduled delivery wait at the gate in main, outside any turn.

## Spikes

1. **A long host call can wait and be cancelled.** `/tmp/turn-slots-spike/host-call.mjs` connected `startRuntimeHost` and `RuntimeClient` from the built driver over in-memory ports. A `turnSlots.acquire` host call stayed pending until main resolved it (300 ms later), and returned "granted". Aborting the runtime-side signal rejected the call with `AbortError`, and main's handler saw its own signal abort. Output: `settled before release: false`, `result: granted after ms >= 300: true`, `runtime side rejected: AbortError`, `main handler saw abort: true`. The method name in the spike does not matter; the design names it `turnGate.acquire`.
2. **Reading the load is cheap and per core.** On this Mac, 10,000 calls of `os.loadavg()` plus `os.cpus().length` took 89 ms (about 9 microseconds each). `os.loadavg()` returned `[40.36, 26.35, 15.97]` with 10 cores, 4.04 per core, matching `uptime`. Node documents a load average of `[0, 0, 0]` on Windows.
3. **Messages to a running thread need no slot.** In `@earendil-works/pi-agent-core` 1.8.0 `agent-loop.js`, the loop reads `getFollowUpMessages()` when the agent would stop and runs them in the same run before `agent_end`. pi's `followUp()` on an idle session only enqueues (`agent-session.js`, `_queueUserInput`). So follow-ups to a running thread extend its turn, and queued messages wait in pi's queue until a run starts.
4. **Extension-triggered turns bypass the driver.** In `agent-session.js`, `sendCustomMessage` with `triggerTurn: true` on an idle session calls `_startRun` directly. The lifecycle plugin uses this for `merge-approved` (`lifecycle.ts`). These turns cannot be held without forking pi; they count toward the limit once running.
5. **The driver has exactly two start calls.** `grep -n "sendReadyMessage(" session-supervisor.ts` finds the direct send (`sendUserMessage`) and the queued start (`startQueuedMessageWhenIdle`) only.
6. **The orchestration tools wait for the target to start.** `launchPromptDelivery` (`app-store-orchestration.ts`, `CHILD_START_TIMEOUT_MS = 10_000`) resolves only when the target runs or replies, which motivates Decision 6.
7. **Queued messages do not survive a restart.** A new driver record starts with `queuedMessages: []` (`session-supervisor.ts`, record creation), and a runtime crash moves queued messages into the composer draft (`moveQueuedMessagesToDraft` in `app-store.ts`). So keeping a held start in main's memory loses nothing that a queued message would keep.
8. **Orchestration reads the queue to tell pending work.** `checkChildNotice` treats a non-empty queue as a run seen and not ended, and `toOrchestrationStatus` returns `"waiting"` for it, which `busyChildReason` refuses to archive. Without Decision 6's `turnStartPending` checks, a child whose brief waits at the gate would get an early "incomplete" notice right after `create_child_thread` returns.

## Risks

- The limit is on by default. A benchmark that starts many children at once (`apps/desktop/tests/perf/parallel-children-profile.spec.ts`, 12 children) must turn it off. A read of every core spec that uses `create_child_thread`, `send_message_to_thread`, scheduled tasks or workflows found at most 4 agent turns running at once (`stop-child-thread.spec.ts` runs a grandchild, a sibling's child and a child; `epic-workflow.spec.ts` runs 3 leads), below the default of 5. User sends never wait. Task 5.2 runs these suites.
- A turn whose question closes can take `used` above the limit for a while. Nothing new starts until `used` drops below it again.
- A held thread selected by the user stays held (Decision 7). The header's "Resume anyway" is the way out.
- A user's send to a thread whose agent start waits at the gate starts at once. The waiting agent message then passes under rule 1 and arrives after the user's message.

## Epic-workflow card answer under load

Added to this change at the user's request. Under load, the core test "a lead's cards are answered in the workflow thread" (`apps/desktop/tests/core/epic-workflow.spec.ts`) logs the answer "" for TASK-1.4's text prompt "Which region?" instead of the typed "eu". It fails the same way on base commit `65795a10`, so this change did not cause it.

### Cause: a product bug in the text prompt

`ExtensionDialog` (`apps/desktop/src/features/extensions/extension-session-ui.tsx`) keeps the typed text in `draft` and resets it in `useEffect(() => setDraft(dialog.initialValue ?? ""), [dialog])`. The effect runs whenever the `dialog` prop is a new object, not only when a new prompt opens. The window gets new but equal dialog objects all the time:

- An extension UI update for the prompt's thread (a status, a title) replaces that thread's whole `sessionExtensionUiBySession` record, and with it the `pendingDialogs` objects.
- The reply to answering another card (`handleRespondToExtensionDialog` in `App.tsx` -> `updateSnapshot` -> `applySnapshotIfNewer`) replaces the whole snapshot when its revision is not older, so every dialog object is new.

`ModalPrompt` (`apps/desktop/src/features/extensions/question-card.tsx`) renders `ExtensionDialog` without a `key`, so the same instance stays and the effect wipes the draft. In the epic test the three leads keep running after they open their cards (`void ctx.ui.input(...)`), so their status and title updates, and the late reply to the "Disk" click, land between `fill("eu")` and the Submit click when the machine is slow. A user who types into a text prompt while threads run loses the text the same way, so the fix belongs in the product, not in the test.

### Evidence

1. Spike `/tmp/turn-slots-spike/e2e/prompt-reset.spec.ts`, against the app built from this worktree: a thread gets the text prompt "Which region?" through the test hook, the test types "eu", then sends a `status` update for the same thread and waits until the extension status line shows it. The text box then held `""` in every run whose window opened; 1 of 3 runs timed out at 60 s under the load before the prompt opened. No wall-clock wait: the barrier is the visible status.
2. The same spike against a copy of the built app (`/tmp/turn-slots-spike/desk-copy/`) with the fix below patched into the renderer bundle: `"eu"` in 3 of 3 runs. A second variant that only changed the effect's dependency to `dialog.requestId` also kept "eu" in 3 of 3.
3. The epic test itself, through the copy, 5 runs each, machine load average 9 to 51 on 10 cores: unpatched 2 of 5 failed, each with `{ title: "Which region?", answer: "" }`; patched 5 of 5 passed.

### Fix

- `ModalPrompt` gives `ExtensionDialog` the key `${card.owner.workspaceId}:${card.owner.sessionId}:${card.dialog.requestId}`. A request id alone is not enough: the workflow thread shows prompts of several leads, and request ids are unique only per thread.
- `ExtensionDialog` sets the first draft in `useState`, from `initialValue` for `input` and `editor` and `""` otherwise, and drops the reset effect. Its focus effect depends on `[dialog.kind, dialog.requestId]`, so a state update no longer moves focus either.
- With one instance per request, an update of the same request keeps the draft, and the next prompt mounts a new instance with its own initial value.

The epic-workflow scenario keeps its text; its check stops failing. The new behaviour gets its own requirement in `user-questions`, whose check fails before the fix in every run, with no wall-clock wait.
