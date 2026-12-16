## Context

See proposal.md for why. The pieces this change touches:

- Pi 1.8.0 (`@earendil-works/pi-agent-core`, `@earendil-works/pi-coding-agent`). `Agent.finishTurn` is a public field. The agent loop calls it after a step's assistant message and all its tool results, before `turn_end`. A return of `{ action: "end" }` ends the run without polling queues or preparing another request. `AgentSession._installAgentBoundaryHooks` wraps `agent.finishTurn` once, in the `AgentSession` constructor: it dispatches the extension `turn_end` boundary, then honours an earlier `end`. After `agent.prompt()` resolves, `AgentSession._startRun` runs a post-run loop. It calls `agent.continue()` when `agent.hasQueuedMessages()` is true, after an auto-retry, after an overflow compaction that retries, or when an `agent_before_settle` extension asks to continue. `AgentSession` has no public plain continue. `sendCustomMessage(message, { triggerTurn: true })` starts a full run from a custom message.
- The driver (`packages/pi-sdk-driver/src/session-supervisor.ts`) keeps the app queue in `record.queuedMessages`. During a run it hands those messages to pi's own steering and follow-up queue (`queueWithPi`). When the session is idle, `startQueuedMessageWhenIdle` asks main's turn gate (`queuedStartGate`) before a queued message starts a turn. `cancelCurrentRun` clears both queues.
- Main's `TurnGate` (`apps/desktop/electron/turn-gate/turn-gate.ts`) holds two kinds of requests: main requests (`request`, used by `passTurnGate` before an agent, schedule or workflow message starts an idle thread) and driver requests (`acquire`, for queued messages).
- `apps/desktop/electron/conversation/app-store-composer.ts`: the user's send queues when the thread runs (`queueForRunningTurn`). `deliverBackgroundInstruction` passes the gate for an idle thread, or queues (`alwaysQueue` or a running thread).
- Child links are `state.childThreadLinks`. Workflow leads nest under the workflow thread through `state.workflows[].nodes[].lead` (see `apps/desktop/src/features/threads/thread-groups.ts`). `descendantThreads` in `apps/desktop/electron/workspace/archive-family.ts` walks links.
- Quit is the `before-quit` handler in `apps/desktop/electron/main.ts`. It already prompts for running script runs (`askToStopScriptRuns`), then flushes persistence and stops runtimes under `QUIT_FLUSH_TIMEOUT_MS`.
- Queued messages are not saved anywhere today. Main mirrors the driver's queue in `queuedComposerMessagesBySession`; `updateQueuedComposerMessages` replaces it with every snapshot, and an empty snapshot queue clears it (`mergeQueuedComposerMessages` in `app-store-utils.ts`). A runtime crash moves the queue into the composer (`moveQueuedMessagesToDraft` in `app-store.ts`). Composer attachments are saved per thread by `AttachmentStore` (`persistence/attachment-store.ts`), with the strict `decodeAttachments`.

## Goals / Non-Goals

Goals: everything in proposal.md, with a thin driver that uses only public pi API.

Non-goals: pausing a single child or lead on its own, a durable queue for threads that are not paused, pausing extension commands and runtime slash commands, cancelling a paused tree, a deadline for the pause wait.

## Spike

Throwaway spike in `/tmp/pause-spike/spike.mjs`, outside the worktree. It uses the installed pi 1.8.0 from the primary checkout's `node_modules`, `createAgentSession` with a custom tool `slow` that waits on a gate, and a scripted `streamFunction`. The pause is one wrapper installed after the session is built:

```js
const inner = session.agent.finishTurn;
session.agent.finishTurn = async (turn, signal) => {
  const decision = await inner?.(turn, signal);
  return pause.requested ? { action: "end" } : decision;
};
```

Results (`node /tmp/pause-spike/spike.mjs` and `node /tmp/pause-spike/spike.mjs cut-reply`):

| Case                                                                                                                                                                  | Result                                                                                                                                                          |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (a) Pause while a batch of two tool calls runs                                                                                                                        | PASS. One provider request. The tools finish and are not aborted.                                                                                               |
| (a) Pause while the model reply streams (held)                                                                                                                        | PASS. One provider request. The reply completes and its tool runs.                                                                                              |
| (b) Session file after the pause                                                                                                                                      | PASS. Message roles `user, assistant, toolResult, toolResult` (plus pi's `system` loadout entry). Nothing aborted.                                              |
| A message in pi's own queue (`prompt(..., { streamingBehavior: "followUp" })`) during the pause                                                                       | FAIL without help: 3 requests. The post-run loop calls `agent.continue()` because pi's queue is not empty. With `session.clearQueue()` at the pause: 1 request. |
| (c) Reopen the session file in a new node process, then `sendCustomMessage({ customType, content: "Resumed after a pause.", display: false }, { triggerTurn: true })` | PASS. One request with roles `user, assistant, toolResult, toolResult, user`, no duplicate. After the run: `..., custom, assistant`.                            |
| Stop now during a tool batch (`session.abort()`), then resume with the cut-off note in a new process                                                                  | PASS. pi saves an error result for each aborted tool call. The request holds one result per call and the notes.                                                 |
| Stop now while the model reply streams, then resume in a new process                                                                                                  | PASS. One request with `user, assistant (aborted), user`.                                                                                                       |

Conclusions the design rests on:

1. Ending a run at a step boundary works with the public `agent.finishTurn` field and does not abort the step.
2. The driver must keep pi's own queue empty while a pause is requested, or pi continues the run.
3. A note-triggered run (`sendCustomMessage` with `triggerTurn: true`) is the public way to continue a saved session, also in a new process. A plain `agent.continue()` would skip `AgentSession._startRun`, so the driver would miss the run's start and settle. So Resume always sends a visible note.
4. After Stop now, the resumed request is valid for both cut points.

## Decisions

### 1. Driver: end the run at the step boundary

Add to `SessionDriver` (`packages/session-driver/src/types.ts`), to `SESSION_METHODS` (`packages/pi-sdk-driver/src/process/protocol.ts`), to `RuntimeDriver` (`apps/desktop/electron/runtime/runtime-driver.ts`) and to `PiSdkDriver`:

- `requestPause(sessionRef): Promise<void>`. If the session has a run active or starting, set `record.pauseRequested = true`, call `session.clearQueue()` (only pi's queue; `record.queuedMessages` stays). Otherwise do nothing. Retries are not cancelled: a reply retried after a provider error is still the current step.
- `resumeAfterPause(sessionRef, note: { customType: string; text: string }): Promise<void>`. Start a run with `session.sendCustomMessage({ customType, content: text, display: true }, { triggerTurn: true })`, through the same start bookkeeping `sendReadyMessage` uses for a thread message (status running, events, `promptStarting`). Once pi's run is active, hand `record.queuedMessages` to pi with `queueWithPi`.
- `cancelCurrentRun(sessionRef, options?: { keepQueue?: boolean })`. With `keepQueue`, skip the three lines that empty `record.queuedMessages`. pi's queue is still cleared.
- `RunCompletedEvent.endedByPause?: true` in `packages/session-driver/src/types.ts`.

The wrapper lives in a new seam `packages/pi-sdk-driver/src/compat/pi-step-end.ts`: `installStepEnd(session: AgentSession, shouldEnd: (turn) => boolean): void`. It wraps `session.agent.finishTurn` as in the spike and keeps a `WeakSet` of sessions so it installs once. It depends on pi wrapping `finishTurn` only in the `AgentSession` constructor, so it belongs in `compat`. The supervisor installs it on every `AgentSession` it adopts. `shouldEnd` returns `record.pauseRequested` and records `record.pauseEndedStep = turn.toolResults.length > 0`.

While `record.pauseRequested` is true, `queueWithPi` hands nothing to pi. At `agent_settled`, the driver sets `endedByPause` on `runCompleted` when `pauseRequested && pauseEndedStep` and the last context message is a tool result. It then clears both flags. After that, `startQueuedMessageWhenIdle` asks the gate as today, and main holds the start.

The flag stays set until the run settles. So a continue that an extension asks for at `agent_before_settle` makes one step and ends the same way (the fourth driver session checks this). An overflow compaction retry follows an error or length stop, so it is still the current step.

### 2. Main: the pause owner and the tree

New folder `apps/desktop/electron/thread-pause/`:

- `pause-tree.ts`: `pauseRootOf(state, ref)` walks up child links (`state.orchestrationChildren`) and workflow leads (`workflowLeadOf`) to the top. `pauseTreeOf(state, root)` is `descendantThreads` over `state.childThreadLinks` plus one link per workflow lead, with the root first. `isTopLevel(state, ref)` is `pauseRootOf(state, ref)` equal to `ref`.
- `pause-owner.ts`: `ThreadPauseOwner`, plain logic behind a small host interface (running facts, `requestPause`, `cancelCurrentRun`, `resumeAfterPause`, store, emit). It keeps `trees: Map<rootKey, PausedTree>`, where `PausedTree = { root, pausedAt, stopping: boolean, threads: Map<key, { ref, cut: boolean }> }`.
  - `pause(root)`: refuse a root that is not top-level or already in `trees`. Add the tree. For every running thread of the tree, add `{ cut: true }` and call `requestPause`. Save.
  - `runStarted(ref)`: if `ref`'s root is in `trees`, add `{ cut: true }` when missing and call `requestPause`. This catches a start that was granted just before the pause.
  - `runEnded(ref, { endedByPause })`: for a listed thread, `endedByPause` sets `cut: false`. Otherwise, a tree that is `stopping` keeps `cut: true`; any other end (final reply, error) removes the thread. Save.
  - `processLost(refs)`: listed threads keep `cut: true`. No other change.
  - `stopNow(root)`: set `stopping`. For each running thread of the tree, close its open questions as Stop does and call `cancelCurrentRun(ref, { keepQueue: true })`.
  - `resume(root)`: first, for every thread of the tree with a saved queue that the driver does not hold yet (decision 2a), call `ensureSessionReady` and `driver.replaceQueuedMessages(ref, queue)`; the gate holds their start, because the tree is still paused. Then, for each listed thread, call `resumeAfterPause(ref, cut ? CUT_NOTE : RESUMED_NOTE)`; the driver withdraws the held queued start when the note run starts, and hands the queue to pi. Then remove the tree's queue files, delete the tree, save, and call `turnGate.update()`. The resumed runs start before the gate opens, so a held queued message cannot start ahead of the note. Resume does not pass the gate: it is the user's start.
  - `pauseAll()` pauses every top-level tree with a running thread that is not in `trees`. `resumeAll()` resumes every tree.
  - A tree is pausing while any of its threads runs, else paused.
  - `CUT_NOTE = { customType: "pi-gui:pause-cut", text: "Paused: the current step was stopped before it finished." }`, `RESUMED_NOTE = { customType: "pi-gui:pause-resumed", text: "Resumed after a pause." }`.
- `pause-store.ts`: `ThreadPauseStore` owns `thread-pauses.json` in the user data folder:

  ```json
  {
    "version": 1,
    "trees": [
      {
        "root": { "workspaceId": "w", "sessionId": "s" },
        "pausedAt": "2026-12-14T10:00:00.000Z",
        "threads": [{ "workspaceId": "w", "sessionId": "s", "cut": true }]
      }
    ]
  }
  ```

  It reads with `readJsonWithBackup` and writes with `writeFileAtomicQueued` (`persistence/atomic-file-write.ts`), like `scheduled-task-store.ts`. The decoder rejects unknown fields, a version other than 1, and malformed values. A file that fails to decode is isolated: the store keeps the error, every save and every pause or resume throws `thread-pauses.json could not be read: <reason>`, and the file is never written. Every change saves at once; `flushPersistence` waits for the store's queued writes. `stopping` is not saved: after a restart nothing runs.

#### 2a. Saved queues

- The same store owns one file per thread of a pausing or paused tree that has queued messages: `thread-pause-queues/<encodeURIComponent(sessionKey)>.json` in the user data folder, holding `{"version":1,"messages":[...]}`. Each message has exactly the fields of `QueuedComposerMessage` (`id`, `mode` `steer` or `followUp`, `text`, `attachments`, optional `threadMessage`, `createdAt`, `updatedAt`). `attachments` decode with `decodeAttachments`; `threadMessage` decodes with exactly the fields of `ThreadMessageDetails`. Unknown fields, another version or a malformed value fail the decode. Attachments are stored inline, like `AttachmentStore` does.
- Writes use `writeFileAtomicQueued`. A queue that becomes empty removes the file and its `.bak`, as `AttachmentStore.remove` does, but only after reading the file decodes; a file that does not decode is never written or removed.
- The owner saves a thread's queue at once whenever `updateQueuedComposerMessages` changes it while its tree is pausing or paused, and saves every thread's queue when a tree is paused.
- At startup the store reads every queue file whose thread is in a saved tree, and main puts each queue into `queuedComposerMessagesBySession`, so the composer shows it as queued. A queue file of a thread in no saved tree is left alone and logged. A queue file that fails to decode is kept as an error on its tree: `resume(root)` of that tree throws `<file name> could not be read: <reason>` before it changes anything. Other trees work.
- Hand-over to the driver: the owner keeps `handedOver: Set<sessionKey>`. When a thread of a paused tree whose key is not in `handedOver` is opened in a runtime process (the open path in `ensureSessionReady`), main calls `driver.replaceQueuedMessages(ref, saved)` and adds the key, and `updateQueuedComposerMessages` ignores an empty snapshot queue for a key with a saved queue that is not handed over. `processLost` removes the crashed keys from `handedOver`, so the next process gets the queue again. The gate holds the queued start until Resume.
- Quit only flushes these files. Nothing moves into the composer.

`app-store.ts` wires the owner: driver `runCompleted` events call `runEnded`, the status change to running calls `runStarted`, `onProcessLost` calls `processLost`. A pause is not ui-state, so `ui-state.json` stays at version 19.

### 3. Nothing starts in a paused tree

- `TurnGateFacts` gets `isPaused(key): boolean` (the thread's root is in `trees`). In `walk()`, a request for a paused key is never granted and gets no reason. A main request for a paused key is removed and rejected with an error named `TurnStartPaused` (`isTurnStartPaused(error)` exported next to `isTurnStartWithdrawn`). `resume(key)` ("Resume anyway") changes the priority only, so it starts nothing for a paused key. A paused thread is not running, so `used()` does not count it.
- `ThreadPauseOwner.pause` calls `turnGate.update()` after it changes `trees`, so main starts that already wait are rejected at once.
- `deliverBackgroundInstruction` takes the `alwaysQueue` path when the thread's tree is pausing or paused, and also when `passTurnGate` rejects with `TurnStartPaused`. This covers agent messages, child completion notices, scheduled runs into a bound thread and workflow messages. The tools then report `queued` through the existing status code in `app-store-orchestration.ts`.
- The user's composer send uses `queueForRunningTurn` when the thread's tree is pausing or paused. Runtime slash commands and extension commands still run.

### 4. Child completion notices

In `app-store-orchestration.ts`, a child run end and `reportInterruptedChildRuns` skip a child that is listed in a paused tree, and keep its `noticeDue`. The notice is sent when its continued run ends, by the existing path. A child whose run ended with a final reply during the pause is not listed, so its notice goes to the parent's queue and arrives on Resume.

### 5. Workflows

`nextStarts(workflow, archived)` in `workflow-scheduler.ts` becomes `nextStarts(workflow, held)`. Its caller in `app-store-workflows.ts` passes `archived || paused`, where `paused` is the workflow thread's tree in `trees`. The runner's only message to a lead is the brief of a lead it starts, so a paused workflow sends nothing to a running lead. Its notices to the workflow thread use `deliver` with `alwaysQueue`, so they wait in the workflow thread's queue like any message.

### 6. Quit

In `main.ts`, a new state `quitThreads: "idle" | "asking" | "waiting" | "done"` runs before the script-run prompt.

- `before-quit` with `quitThreads === "idle"` and `store.runningThreadCount() > 0`: prevent, set `asking`, and show `dialog.showMessageBox` with `type: "question"`, the message and detail from the spec, `buttons: ["Pause and quit", "Quit now", "Cancel"]`, `defaultId: 0`, `cancelId: 2`. It uses the main window as parent when one is open.
- Pause and quit: `store.pauseForQuit()` calls `pauseAll()` and returns the keys of the threads that run now. Set `waiting` and publish `quitWait: { threads: N }` in state. Create a window if none is open. When none of those keys runs, clear `quitWait`, set `done` and call `app.quit()`. The wait has no deadline: the user chose it, and Quit now ends it.
- Quit now (prompt): set `done`, call `app.quit()`. Nothing new is paused.
- Quit now (wait notice, IPC `quitNow`): set `done`, call `app.quit()`. The threads still running keep `cut: true`.
- Cancel: set `idle`. Create a window if none is open, as `askToStopScriptRuns` does.
- `asking` and `waiting` prevent further `before-quit` events, as `quitRuns` does.
- In the flush step, `flushPersistence` waits for a Resume in progress and for the pause store's queued writes, so the saved trees and queues are durable. The 5 s flush budget then applies as today.

`apps/desktop/tests/helpers/electron-app.ts`: `close()` installs a `dialog.showMessageBox` wrapper in main that answers a call whose buttons include "Pause and quit" with 1 (Quit now), unless the test has set `globalThis.__piQuitPromptAnswered`. Other dialogs pass to the previous function. Existing tests keep today's quit, including "a worker run cut off by quitting is reported after restart". The new tests set the marker and answer with their own wrapper, as `mockPromptAnswers` in `project-runs.spec.ts` does.

### 7. Renderer

- `SessionRecord` (`apps/desktop/contracts/desktop-state.ts`) gets `pause?: { readonly state: "pausing" | "paused"; readonly root?: { readonly workspaceId: string; readonly sessionId: string; readonly title: string } }` (`root` only on a thread that is not the root) and `pauseAvailable?: true` (on a top-level thread whose tree runs and is not paused).
- `DesktopAppState` gets `pausedThreadCount: number`, `pauseAllAvailable: boolean` and `quitWait?: { readonly threads: number }`.
- `PiDesktopApi` (`apps/desktop/contracts/ipc.ts`) gets `pauseThread(target)`, `stopPausingThread(target)`, `resumeThread(target)`, `pauseAllThreads()`, `resumeAllThreads()` and `quitNow()`, wired like `resumeThreadTurn`.
- `apps/desktop/src/features/threads/thread-pause-chip.tsx`, next to `TurnWaitChip` in the Topbar: `span.meta-chip.thread-pause[data-testid=thread-pause][data-state]` with the text, and buttons `thread-pause-button` ("Pause"), `thread-stop-now` ("Stop now"), `thread-resume` ("Resume"), and for a child a link button `thread-pause-root` with the root's title. Actions go through `runStateAction`, so errors show with the existing action feedback.
- `threadIndicator` in `thread-groups.ts`: after the own question checks, `pause.state === "pausing"` gives `"pausing"` and `pause.state === "paused"` gives `"user-paused"`, before `running` and `turnWait`. `sidebar.tsx` draws a status mark for each, titled "Pausing - finishing current step" and "Paused". CSS in `apps/desktop/src/styles/sidebar.css`: both marks are 8px rings with `border: 1.5px solid var(--muted-strong)`, like `.session-row__status--slot`; the pausing ring is dashed. The header chip uses the `meta-chip` colours. Nothing uses `--status-error` or `--error`.
- `sidebar.tsx`: a "Pause all" button (`data-testid="pause-all"`) in the Threads section tools when `pauseAllAvailable`. A banner `data-testid="paused-threads"` below the section head when `pausedThreadCount > 0`, with the text and a "Resume all" button (`data-testid="resume-all"`).
- A wait notice `div[role=status][data-testid=quit-wait]` at the top of the main area while `quitWait` is set, with its text and a "Quit now" button (`data-testid="quit-wait-now"`). It does not block the window, so the user can still answer a question that holds a step.
- Strings go in `apps/desktop/src/i18n/messages/en.ts`.

### 8. Interplay with existing behaviour

- Load pause and slots: the pause check comes first in `walk()`. A start held for load or a slot in a tree that is then paused stays held by the pause after the load drops. A paused thread shows only "Paused", never "Paused - high load".
- Runtime crash: for a thread that is not in a pausing or paused tree, nothing changes. For a thread in one, `onProcessLost` in `app-store.ts` skips `moveQueuedMessagesToDraft`, so its queue stays in `queuedComposerMessagesBySession` and in its saved file. It still gets "Interrupted: the pi runtime stopped unexpectedly" before its next request. The owner keeps it cut off, so on Resume it also gets the cut-off note, and its queue is handed to the new process (decision 2a). The pause state and queues live in main, so a crash cannot lose them.
- A thread whose step waits on a question stays pausing until the user answers or clicks Stop now.
- Archive: a paused thread can be archived like any idle thread. Its tree record stays. This is harmless.

## Review bar

The scenario checks prove, with real pi and the scripted provider: that a pause ends a run after its step and makes no next request, and that an extension's continue makes one step that ends the same way; that the saved step is sent once on Resume, also after a restart; that the pause covers a parent, its child and its grandchild end to end; that a pause on a workflow thread covers its running leads and their children, continues them on Resume, and starts no new lead (a unit test of the tree resolution and the owner: the driver test proves the step end for any session, and the renderer reads each thread's pause state from the owner as it does for children); that the user's message, a `send_message_to_thread` message, a child completion notice and a scheduled run to a paused thread wait in its queue and arrive once; that the gate holds every start of a paused tree; that a run granted before the pause is asked to pause at once (owner unit test); Stop now on several running threads and its note; Pause all and Resume all; that the Paused mark uses the muted colour token and not the error colour; Pause on a tree where only a child runs; Resume starting the continued runs at once while the turn limit is reached; the saved pause state, the saved queue with attachments and their strict decoders; a crash during a pause that keeps the queues of a pausing and of an already paused thread; the quit prompt's three answers, the wait, Quit now during the wait, restart as paused with a user message (with an image) and a `send_message_to_thread` message still queued and delivered once on Resume; and the notice rules for a paused child.

They do not prove: the layout of the chip, status marks, banner and wait notice, and the colours of anything but the Paused mark and chip; the quit prompt's look and which window it is attached to; the image part reaching the model after a restart (the composer shows it queued, and sending a queued image is existing behaviour); a hard kill of the app process (not a quit) during Resume, which could leave a delivered queue file behind. The proposal claims none of these. These are accepted risks.

## Risks / Trade-offs

- [The `finishTurn` seam relies on pi wrapping the hook only in the `AgentSession` constructor] -> It is isolated in `compat/pi-step-end.ts`, and the driver test fails when pi changes the order.
- [A continue that pi starts on its own makes one more request during a pause] -> The flag holds until the run settles, so that continue ends after its first step.
- [A tool batch that asks pi to stop (`terminate`) leaves a tool result last, so Resume continues a run that would have ended] -> The model gets one more request with the note and can reply that it is done.
- [Resume of a big tree starts many runs at once, over the turn limit] -> They were all running before the pause. Queued messages still pass the gate.
- [Saved queues with images can be large] -> One file per thread, written only for paused trees, like composer attachments.
- [A hard kill of the app between Resume's hand-over and the removal of the queue files could deliver a message again after restart] -> The owner runs each Resume to its end as one operation, and `flushPersistence` waits for a Resume in progress, so a quit cannot cut it. Only a hard kill can; it is an accepted risk.
- [The pause wait can last long when a step waits on a question] -> The window stays usable, and Quit now is always offered.

## Size

The change has 15 new scenarios, so it is larger than the usual change. It touches the driver, the gate, a new owner and store, the composer, orchestration, workflows, the crash path, quit and the renderer. Two slices were offered (pause and resume a tree; Pause all and pause on quit). The user chose one change and one pull request, because the slices share the owner, the store and the contracts.

## Left out

- Pause or Resume of a single child or lead: the user asked for top-level only.
- A dismiss button on the paused banner: not asked.
- Cancel in the wait notice: not asked; Quit now is the only action.
- Pausing extension commands and runtime slash commands: they are not messages.
- Pausing threads that start in another tree during the quit wait: they are cut off by the quit as today.
- Holding new-thread scheduled runs while trees are paused: they start new trees, which are not paused.
- Dropping the pause record when a paused thread is archived: harmless.

## User decisions

- Queued messages of a paused tree are saved, attachments included, and delivered on Resume after a restart. A crash keeps them queued too.
- One change and one pull request.

## Review fix round 1

The fix plan is in `tasks.md`, section "Review fix round 1" (RF1.1 to RF1.11). No scenario text or check command changes. These design decisions change with it:

- Driver (decision 1): a new flag `queueHeldFromPi` keeps the app queue out of pi from `requestPause` until the queue is handed to pi again. While the flag is set, no queued message counts as delivered (RF1.1).
- Owner (decision 2): `pause()` sends the pause requests before it saves, and `pauseAll()` pauses every tree at once (RF1.6). Resume opens every listed thread (RF1.4). If any continuation fails, Resume keeps the tree and every queue file. It asks the threads that did resume to pause again, then throws (RF1.3). Saved queues load for every thread of a saved tree, found through the topology (RF1.2).
- Saved queues (decision 2a): a queue file whose primary is corrupt is an error even when its `.bak` is valid. It is never written or removed (RF1.5).
- Workflows (decision 5): the runner checks the pause again after the awaits of a lead start (RF1.7).
- Quit (decision 6): Pause and quit waits only for the threads that ran when the user chose it (RF1.9).

## Review fix round 2

The fix plan is in `tasks.md`, section "Review fix round 2" (RF2.1 to RF2.3). No scenario text or check command changes. These design decisions change with it:

- Quit (decision 6): Pause and quit takes the threads to wait for, and the trees to pause, before any await, at the moment the user chooses. `pauseForQuit` no longer awaits `initialize()` (RF2.1).
- Saved queues (decision 2a): the store refuses every write over a corrupt queue file, so no caller can replace it. The owner keeps every queue error found at load, also for a thread that is in no saved tree yet. The owner's own skip of unreadable queues is removed (RF2.2).

## Review fix round 3

The fix plan is in `tasks.md`, section "Review fix round 3" (RF3.1 and RF3.2). No scenario text or check command changes. Quit (decision 6) changes: main enters `waiting` the moment the user chooses Pause and quit, before the pause save, so Quit now acts from then until the app quits. A Quit now pressed during the save makes main return after the save, and a failed save does not undo it (RF3.1).

## Review fix round 4

The fix plan and an audit of the whole quit path are in `tasks.md`, section "Review fix round 4" (RF4.1 to RF4.4). No scenario text or check command changes. These design decisions change with it:

- Owner (decision 2): `pause()` puts the tree write and every initial queue write into the store's write chain before its first await. It rejects when the tree write fails. Failed tree and queue writes are recorded and tried again on every `flush()`.
- Saved queues (decision 2a): the store's `flush()` waits until its write chain is stable, also for writes queued while it waits. The quit flush's 5 s bound still limits it.
- Quit (decision 6): a Quit now pressed at any point of the pause setup gets every write the setup decided, within the 5 s bound. A failed tree write makes Pause and quit show the error and stay open, with the trees still paused in memory.

## jk merge alignment

The merge of `jk` brought the archived change "transcript-only thread messages" (specs `thread-message-rows`, `thread-messages`, `runtime-recovery`). The user decided that a paused tree follows its rule. The fix plan is in `tasks.md`, section "jk merge alignment".

### What jk does (merged code)

- A thread message is a `SessionQueuedMessage` with `threadMessage` details. `deliverBackgroundInstruction` queues it with mode `steer` (`app-store-composer.ts`), so pi delivers it before follow-ups.
- Main keeps it in `queuedComposerMessagesBySession`, like any queued message. `resolveQueuedComposerMessages` shows only follow-ups without `threadMessage`, so the window never lists it. Once pi delivers it, the transcript shows its `thread-message-row`.
- A Stop that ends a run moves the unstarted thread messages out of the driver queue into pi's `nextTurn` list (`holdForNextRun` in `session-supervisor.ts`). The snapshot reports them as `heldThreadMessages`, and main mirrors them in `heldThreadMessagesBySession`. pi's `_prepareRun` puts `nextTurn` messages right after the next run's starting message, in the same model request. `holdForNextRun` skips a message whose id is already held or already in the session.
- At a crash, `moveQueuedMessagesToDraft` gives the user's queued messages back to the composer. It hands the thread messages, queued and held, to `runtimeRouter.holdThreadMessages`, which holds them in the next process before the thread's first request. This hold lives in memory only.
- `queueWithPi` hands the driver queue to pi. During a run, a steer is read at pi's next steering poll.

### Why three scenarios failed

- The window never lists a thread message, so the checks that expected one queued failed. The code was right; the scenarios were wrong.
- Resume hands the queue to pi at `agent_start` (`handQueueOnRunStart`). A steer then lands either in the first request, if the hand-over beats pi's first steering poll, or after the first step. Steers come before follow-ups, so "agent note 2" reached the model before "Ping SCHED 3", not in queue order.
- After a crash, the thread messages rode in the Resume note's request, so the note was not the last user message.

### Delivery on Resume (decision, now in the spec)

- **A thread whose run the pause ended (listed):** `resumeAfterPause` first takes the unstarted thread messages out of the driver queue. In one queue step it hands them to `holdForNextRun`, and only then sends the note. pi puts them right after the note, in the note's request, in arrival order. Messages a Stop held before the pause come first, as jk does. `holdForNextRun` drops a message already held or already in the session, so each arrives once. The user's messages and scheduled runs stay in the driver queue as follow-ups. They are handed to pi at run start, and pi delivers them one at a time, in queue order, each when the run would otherwise stop.
- **A thread with no run to continue:** nothing changes. When the gate opens, `startQueuedMessageWhenIdle` starts the first steer, which is the first thread message, as the run's first message. The other thread messages go to pi as steers and the follow-ups after them. Thread messages therefore still come first, in arrival order.
- This removes the race. The order is fixed by pi's `nextTurn` handling, which jk's Stop path already relies on.

### Durability of thread messages in a paused tree

- **What is saved.** The owner's saved queue for a thread is its held thread messages (`heldThreadMessagesBySession`) followed by its queued messages, without a second copy of any thread message id. Held messages are saved as mode `steer` with no attachments. The owner saves when either list changes for a thread in a pausing or paused tree. Thread messages are therefore in `thread-pause-queues/` from the moment they wait.
- **Within one app run, no crash.** Queued thread messages wait in the driver queue. `queueHeldFromPi` keeps them out of pi, and the gate holds every start. Held ones wait in pi's `nextTurn` list. Resume delivers both as described above.
- **After a crash.** For a thread in a pausing or paused tree, `onProcessLost` still skips `moveQueuedMessagesToDraft`. Instead it moves main's held thread messages for that thread into the front of its main queue (no second copy of an id), clears the held entry, and saves. It does this before `threadPauses.processLost`, so the thread is marked unhanded. When the thread opens in the new process, `handSavedQueueToDriver` gives the whole queue, thread messages included, to the driver. jk's in-memory router hold is not used for paused threads. The saved file is the only copy that must survive, so it is the one used.
- **After a restart.** `threadPauses.load()` puts every saved message into `queuedComposerMessagesBySession`. `resolveQueuedComposerMessages` hides the thread messages and shows the user's and scheduled ones as queued. On open, `handSavedQueueToDriver` hands them over, and Resume delivers them as above. A message that was held in pi before the quit is now a queued thread message, so it arrives with Resume's first run.
- **Removal.** Unchanged: the queue files go when the tree is deleted after every listed thread resumed (RF1.3). pi saves a `nextTurn` message when the run takes it. A hard kill between Resume and that save is the accepted risk already listed.
- **Decoder.** jk added `literal` to queued messages and made the thread message sender ids optional. It also added `appSender`, either `{kind:"workflow", parentTask, subtask?}` or `{kind:"pi-gui"}`. The strict queue decoder accepts exactly these fields. Today it rejects them, so a saved queue with a workflow message or a card reply would not load, and Resume of its tree would fail.

### Other specs checked against jk

- `turn-slots` and `runtime-recovery` deltas are restated on jk's current requirement text: "oldest task first", and "queued messages that the user wrote".
- jk's runtime-recovery requirement "A thread message waiting at a crash goes with the next run" holds for paused trees: the message stays out of sight, is never sent on its own, and reaches the model with Resume's run.
- jk's "A task keeps its place until its whole tree has been idle for 30 seconds" means a paused tree can lose its place in the gate's order. Resume is the user's start and passes at once, so this changes nothing the spec claims.
- `child-completion-notice` and `app-quit` deltas still match jk's base text. jk's notice is a thread message, so a notice to a paused parent waits out of sight like any thread message.

### Review bar addition

The scenarios now also prove:

- Thread messages to a paused tree never show in the queued list or the composer.
- They arrive once, first and in arrival order, and then show as `thread-message-row`s.
- Within one run, after a crash and after a restart, they are delivered exactly once on Resume.
- The decoder accepts jk's new fields.
- A Stop-held thread message is saved with the tree.

Not proven: delivery of a thread message that a Stop held before the pause, in a thread with nothing else to run, within one app run. It follows jk's own rule and waits for the thread's next run. The proposal claims only that it is saved and, after a restart, waits like other thread messages.

## Review fix round A1

The fix plan is in `tasks.md`, section "Review fix round A1" (A1.1 to A1.8). These design decisions change with it:

- Driver (jk alignment, delivery on Resume): a thread message handed to pi's nextTurn list is marked started, so a later queue replacement drops it. A replacement also drops any thread message that is held or already in the session. This closes the race for Resume and for jk's Stop path alike.
- Saved queues (decision 2a): there is no hand-written schema any more.
  - Thread message details decode through the shared `readThreadMessageDetails`, and the result must equal the saved object exactly.
  - Queued messages decode through a map typed over every field of `QueuedComposerMessage`, so a new contract field fails typecheck until it is decoded. This adds jk's `sentFrom: "phone"`.
  - Unknown fields are still rejected.
- Contract: the crash scenario now stops C with a thread message waiting before the pause. So it checks that a Stop-held thread message survives a crash during a pause and arrives once on Resume. C is now an idle member of the tree, not a listed one. The listed-thread crash path stays checked through A.
- Display (decision 7), a user decision during review: every thread of a pausing or paused tree shows a pause state.
  - Membership comes from the links (`pauseRootOf`, `pauseTreeOf`), so a restart, or a child linked later, needs no saved list.
  - A member that runs shows `pausing` until its run ends, then `paused`. An idle member shows `paused` at once. The top-level thread shows `pausing` while any member runs.
  - The listed threads still decide only what Resume continues.
  - The banner counts top-level threads whose tree has stopped, not their child threads.
  - The plan is A1.6 to A1.8 in tasks.md.
