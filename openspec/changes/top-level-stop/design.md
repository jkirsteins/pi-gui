# Design

## Context

See proposal.md for why. Facts read from the code on the task's base:

- `AppStore.cancelCurrentRun(ref)` in `apps/desktop/electron/application/app-store.ts` is the single entry for Stop. The window's IPC handler (`desktopIpc.cancelCurrentRun` in `apps/desktop/electron/ipc/register-desktop-ipc.ts`, `owners.conversation` is the store) and the phone (`stop: (sessionRef) => store.cancelCurrentRun(sessionRef)` in `apps/desktop/electron/main.ts`) both call it. It calls `orchestrationOwner.cancelChildRunsForParent(ref)`, then `conversationOwner.cancelCurrentRun(ref)`.
- `cancelChildRunsForParent` (`apps/desktop/electron/orchestration/app-store-orchestration.ts`) reaches only orchestration children whose parent is `ref`. For each it withdraws a waiting turn-gate start and calls `driver.cancelCurrentRun`. It does not close questions and does not touch `noticeDue`. Its only caller is `AppStore.cancelCurrentRun`.
- A run-ended notice is owed while the child record has `noticeDue`. `checkChildNotice` and `deliverChildNotice` both return at once without it. `dropChildNotice(ref)` clears `noticeDue` for every record whose child is `ref`; it runs synchronously before its first await.
- `AppStore.stopThreadRunIfBusy(ref, { dropNotice })` (private) does: `dropChildNotice` when asked, `turnGate.withdraw`, and, when the thread runs or has queued messages, `conversationOwner.cancelCurrentRun(ref)`. That closes open questions (`closePendingQuestions`, which skips workflow leads, whose questions are relayed to the workflow thread) and calls `driver.cancelCurrentRun(ref)` without `keepQueue`. `stop_child_thread` and `standDownTask` use it with `dropNotice: true`.
- `driver.cancelCurrentRun` without `keepQueue` clears the user's queue and holds unstarted thread messages for the thread's next run (`holdForNextRun` in `packages/pi-sdk-driver/src/session-supervisor.ts`). Held messages start no run.
- The pause owner's topology is `{ childLinks: state.orchestrationChildren, workflows: state.workflows }`. Lifecycle workers are orchestration children of their lead (created with `create_child_thread`).
- The composer's primary button is Stop when `selectedSession.status === "running" && !hasSendInput` (`composer-panel.tsx`). `submitComposerDraft` in `use-session-composer.tsx` calls `stopCurrentRun()` on Enter with no input while running, and with an open question, nothing ticked and no input. `composer-panel.tsx` also shows a "Stop run" button (`stop-while-preparing-task`) while a task draft is prepared. No menu item or other shortcut calls `cancelCurrentRun`.
- `withThreadPause` in app-store.ts projects `pause` and `pauseAvailable` onto session records and keeps the identity of rows that did not change. It returns early when no pause is active.
- `handlePhoneCommand` (`apps/desktop/electron/remote/phone-commands.ts`) answers `stop` with `ok` at once and runs the stop in the background, so a refusal inside the store cannot reach the phone.
- `setChildSupervisionLoop` (window IPC, no renderer caller) with gate `stop` calls `cancelChildRun`, which keeps `noticeDue`, so the parent gets a notice with `Status: stopped`.

## Spikes

Spike 1, `/tmp/spike-top-level-stop/spike.ts`, run with `node --experimental-strip-types` on a copy of `pause-tree.ts`. Topology: workflow W with lead L, L's child D, D's child G, top-level A with child C. Result: `isTopLevel` is true for W and A and false for L, D, G and C; `pauseRootOf` of L, D and G is W; `pauseTreeOf(W)` is W, L, D, G; `pauseTreeOf(A)` is A, C. So the pause tree already reaches a lead's workers and grandchildren, and the top-level rule marks every one of them as a sub-thread.

## Goals / Non-Goals

**Goals:**

- Stop is offered and accepted only on top-level threads.
- Stop on a top-level thread ends every run in its tree and starts nothing.
- No "[Worker run ended]" notice comes out of a Stop.

**Non-Goals:**

- A mark that keeps stopped threads stopped. A later user message or scheduled run starts a run as today.
- Changes to Pause, Stop now, Resume, `stop_child_thread` or `setChildSupervisionLoop`.
- Hiding Stop in the iOS app. It needs a protocol field and an iOS change; the phone gets an error result instead.

## Decisions

### One rule, computed in main

Add to `pause-tree.ts`:

```ts
/** Keys of every thread that is not top-level: it has a parent link or is a workflow's lead. */
export function subThreadKeys(topology: PauseTopology): ReadonlySet<string>;
```

It collects the child key of every child link and the key of every workflow node's lead, and keeps those for which `isTopLevel` is false. That way it agrees with `isTopLevel` also for odd links such as a self-link or a cycle, and it costs one `isTopLevel` call per linked thread, not per thread.

Main projects `subThread: true` onto each session record in the set, in the same pass as `withThreadPause` (rename it if that helps, for example `withThreadTreeMarks`). The early return must then also require that no session is or was marked. A row whose marks did not change keeps its identity. `SessionRecord` gets `readonly subThread?: true` with a doc comment that names the rule.

Alternative: the renderer derives the rule from `childThreadLinks` and `workflows`. Rejected: two copies of the rule, and the phone check in main would still need it.

### The composer reads the mark

In `composer-panel.tsx`, `primaryActionIsStop` becomes `!selectedSession.subThread && selectedSession.status === "running" && !hasSendInput`. In `use-session-composer.tsx`, `stopCurrentRun` returns at once when `selectedSession?.subThread`. The two Enter paths that call it then do nothing. The button with no input on a running sub-thread is "Send message", disabled because `hasSendInput` is false.

### The tree Stop is plain logic over a host

New `apps/desktop/electron/thread-pause/tree-stop.ts`:

```ts
export interface TreeStopHost {
  topology(): PauseTopology;
  /** What Stop does today for the thread the user stops: close questions, end the run, drop the queue. */
  stopTop(ref: ThreadRef): Promise<void>;
  /** stop_child_thread's steps: forget the parent's notice, drop a waiting start, and stop the run and queue if busy. */
  stopBelow(ref: ThreadRef): Promise<void>;
}

export async function stopTree(host: TreeStopHost, ref: ThreadRef): Promise<"stopped" | "refused">;
```

`stopTree` returns `"refused"` with no host call when `isTopLevel(topology, ref)` is false. Otherwise it takes `pauseTreeOf(topology, ref)` once and runs `stopTop(ref)` and `stopBelow` for every other thread together (`Promise.all`), and returns `"stopped"`.

`AppStore.cancelCurrentRun` becomes: initialize; return `emit()` when the session is unknown; otherwise `await stopTree(host, ref)` and return `emit()`. The host is `stopTop: (ref) => this.conversationOwner.cancelCurrentRun(ref)` and `stopBelow: (ref) => this.stopThreadRunIfBusy(ref, { dropNotice: true })`. When refused, nothing changes. `cancelChildRunsForParent` and its entry in the orchestration owner's interface are removed.

Why no notice can come out of the Stop: a notice is owed only for a thread's own run, and `stopThreadRunIfBusy` clears that thread's `noticeDue` synchronously before it cancels that thread's run. So the run that the Stop ends has no notice left to send, whichever order the threads stop in. The top-level thread has no parent, so it owes none.

Why nothing restarts: the user's queues are dropped, thread messages are held for the next run (they start none), waiting turn-gate starts are withdrawn, and no notice wakes a parent. The workflow runner (`nextStarts` in `workflow-scheduler.ts`) starts a waiting subtask only when a concurrency slot is free and its dependencies are merged. A stopped lead still counts as running, and slots and merges change only when a lead's task state reaches done or the user changes the plan. A Stop changes neither.

Alternative: walk the tree in the orchestration owner, as `cancelChildRunsForParent` did. Rejected: workflow leads are not orchestration children, and the pause tree is already the tree the user knows from Pause.

### The phone gets an error

In `handlePhoneCommand`, before running a `stop`, return `result(id, "Stop works only on a top-level thread.")` when `found.session.subThread` is set. The store still refuses on its own, so a stale snapshot cannot stop a sub-thread either.

### Tests that used Stop on a child

- `child-completion-notice.spec.ts`, "a stopped worker run is reported as stopped": instead of selecting the child and clicking "Stop run", call `globalThis.window.piApp.setChildSupervisionLoop({ childThreadId, gate: "stop" })` with the child's `childThreadId`. Keep the test name.
- `thread-pause.spec.ts`, "a crash during a pause keeps the queue and Resume delivers it once": instead of selecting C and clicking "Stop run", run `stop_child_thread` from A with `{ thread_id: threadId(c), reason: "test stop 4" }` through the test's `tool` helper. Keep the rest.
- `turn-gate.spec.ts`, "stopping a parent drops its child's start waiting at the gate", stops top-level A and keeps passing; it now runs through `stopTree`.

## Risks / Trade-offs

- A thread of the tree that runs while the Stop is under way can still call `create_child_thread` before its own cancel lands. That new child is not in the tree taken at the start, so it keeps running. The window is the time of one cancel; accepted.
- A notice whose delivery began before the Stop, for a run that ended before it, is still delivered and can wake its parent. It reports a run the Stop did not end; accepted.
- Stop while the tree is pausing: the top-level thread runs, so the composer shows Stop. The tree Stop cancels every run in the tree; the pause owner then counts each as cut off and Resume continues them. This is today's behaviour for the stopped thread, now for the whole tree. Not changed here.

## Review bar

The scenario checks prove:

- The sub-thread rule: `subThreadKeys` agrees with `isTopLevel` for child links at any depth and for workflow leads (unit).
- The tree Stop logic: `stopTree` stops the top once and every other thread of the pause tree once, including workflow leads and their workers, and refuses a sub-thread with no call (unit, fake host).
- The phone refusal: `stop` for a marked sub-thread gets the error and never reaches the store (unit).
- On the real Electron app with a fake model server: the `subThread` mark in the window's state, no "Stop run" button on a running child and grandchild, Enter sends no `cancelCurrentRun`, main ignores a direct `cancelCurrentRun` for a child, a child still takes a new message, and Stop on a top-level thread ends the runs of its child and grandchild, closes the open question, drops the queue, starts no run for 3 seconds and adds no "Run ended" row.
- The `stopped` notice status still works through `setChildSupervisionLoop`, and the pause crash scenario still works with `stop_child_thread`.

The checks leave out (accepted risks):

- A workflow lead stopped end to end in the app. Only the unit test covers leads; the app test uses `create_child_thread` chains. Both use the same `pauseTreeOf` tree.
- The races in "Risks / Trade-offs": a child created during the Stop, and a notice already being delivered.
- The look of the composer (icons, layout). Only button labels and presence are checked.
- The iOS app. It shows Stop as before and gets the error result.

## Review fix round 1 decisions

- **Stop closes a lead's questions.** `closePendingQuestions` skips workflow leads, because a reply typed in a lead's composer must not close a question relayed to its workflow thread. Stop now uses its own store call, `closeQuestionsForStop`, with no lead skip. Extension code in the lead's run that awaits `ctx.ui.select` with no signal (a tool, or a `before_agent_start` hook as in the test) otherwise keeps the lead's run alive and the tree Stop never ends. The test uses the hook, because in the test environment a lead sends no model request to the scripted server, so a model tool call cannot be scripted. Only the tree Stop can reach a lead through Stop, because a lead is a sub-thread.
- **The top's own waiting start is dropped.** `stopTop` withdraws the top's start at the turn gate before it cancels, as `stopBelow` does for the other threads.
- **The phone asks main, not the row.** `refreshState` replaces the session rows before it awaits child hydration, and the marks return only at the next emit. So the phone handler calls `host.isSubThread(ref)`, which runs `isTopLevel` on main's thread links. The `subThread` mark still drives the composer.
- **Abort first, then close questions** (implementer's change in `cancelCurrentRun` in `apps/desktop/electron/conversation/app-store-composer.ts`). The abort goes out before the closed question answers the tool, so the tool's return cannot start another model request. This also applies to plain Stop, `stop_child_thread` and task stand-down, which share that function. Kept: it removes a stray model request and changes nothing else that a user sees.
- **The pause crash test expects no notice after `stop_child_thread`.** `stop_child_thread` forgets the notice by design, so the updated scenario's test checks that A gets no "stopped" notice. The scenario text did not mention a notice and is unchanged.

## Open Questions

- Should `setChildSupervisionLoop` with the gate `stop` also be refused for sub-threads? It has no window caller. This design keeps it and uses it to keep the `stopped` notice status tested. Refusing it would leave `stopped` with no route and its scenario would be dropped.
