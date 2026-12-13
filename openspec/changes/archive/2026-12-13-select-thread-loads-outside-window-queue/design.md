## Context

Findings from reading the code at `8ed0a94f`:

- Every thread selection reaches main's `selectSessionFast` in `apps/desktop/electron/application/app-store.ts`, through `selectSession` in `workspace/app-store-workspace.ts`. The callers are the `selectSession` IPC handler and the extension action `selectThread` in `ipc/register-desktop-ipc.ts`, notifications through `runWindowScopedForWindow` in `main.ts`, and extension views in `extensions/extension-view-actions.ts`. All of them run inside `WindowOwner`'s single `SerializedActionQueue`. One change in `selectSessionFast` covers them all.
- `selectSessionFast` applies the selection (`applyFastSessionSelection`), then awaits `hydrateSelectedSessionAfterSelection`. That awaits `ensureSessionReady`, which calls `driver.getTranscript` and `driver.openSession`. Both go to the thread's runtime process (`runtime-driver.ts` `forSession`), so both wait until its pi is ready. The whole wait happens inside the queue.
- `startSelectedSessionHydration` already runs the same hydration without awaiting it. It takes a new `selectionEpoch` and routes errors to `handleSelectedSessionHydrationError`. Startup uses it for the restored thread. Session events use it right after `applyFastSessionSelection` for a followed thread (`app-store.ts` near line 4815). That is the exact pair this change needs.
- `hydrateSelectedSessionAfterSelection` changes no selection. It returns early through `isCurrentSelectionEpoch` when a newer selection exists. `publishSelectedTranscriptFor` publishes only for the selected thread.
- Main's store has one selection. `WindowOwner` keeps one view per window and applies it to the store at the start of each queued action. A state emitted outside an action is projected through the window's own view (`pushState`). So a store change made by a background load cannot move the window to another thread.
- Overlapping loads of one thread are safe. `ensureSessionSubscribed` checks and sets with no await between. The driver dedupes concurrent `openSession` calls with `singleFlight` in `ensureRecord` (`packages/pi-sdk-driver/src/session-supervisor.ts`). Startup and the TASK-257 composer path already overlap loads today.
- The renderer applies navigation at once (`src/app/actions/view-switch.ts`). So the window shows Settings or another thread right away even while main is stuck. The hold is only visible in main's state: `getState` is not queued and returns the window's view as of the last finished queued action.
- `WindowOwner.publishTranscript` skips a push when the transcript equals the last one it sent to that window (`lastPublishedTranscript`). The renderer drops its transcript record when main's state moves the selection to a thread that does not match it (`withLiveSnapshot` in `src/app/desktop-app-state.ts`). `publishTranscript` for a thread whose history is not loaded waits in `getSelectedTranscriptForView` for pi.

## Spikes

All spikes ran in a copy of `HEAD` exported to `/tmp/spike-281-8/repo` with its own `pnpm install`, in the core lane (`PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background`), with the existing `PI_APP_TEST_RUNTIME_START_GATE` hook.

1. **The hold is real, but only in main.** On `HEAD`, with the gate held and B selected, the Settings shortcut showed the Settings surface in 10 ms. That is the renderer's optimistic patch. Main's state still had `activeView: "threads"` after 5 seconds, and a following selection of C did not reach main's state within 5 seconds. Both took effect only after the gate was removed. Without the selection of B, main showed Settings within 5 seconds. So the checks must read main's state, not the screen.
2. **The fix in `selectSessionFast` frees the queue.** I replaced the awaited hydration with `applyFastSessionSelection(sessionRef)` and `startSelectedSessionHydration(sessionRef)`. Main then showed Settings 13 ms after the shortcut, and main selected C within 5 seconds. C's history showed about 0.9 s after the gate was removed. B's never showed.
3. **The fix alone leaves a stuck "Loading history...".** Sequence: B ready and shown, gate created, C selected (pi held), B selected again. Main's thread was B and `getSelectedTranscript` returned B's 2 entries. But the window kept showing "Loading history..." for 6 seconds and more. Cause: the window's last sent transcript was still B's from the first selection. C's push waited for pi, so it never replaced it. The renderer had dropped B's record when main selected C. So the window owner skipped B's push as unchanged. On `HEAD` this cannot happen, because main selects B only after C's history was pushed.
4. **Forgetting the last sent transcript fixes it.** In `publishTranscript`, before the load, I deleted `lastPublishedTranscript` for the window when its thread differs from the window's current view. Both new tests then passed. `tests/unit/window-owner-pushes.spec.ts` passed.
5. **The two tests fail without the change.** On `HEAD`, test 1 failed at main's Settings check (`"threads"` instead of `"settings"`), and test 2 failed at "main's thread is B within 5 seconds". With only the `selectSessionFast` change, test 2 failed at "B's reply shows".
6. **A late store selection cannot move the window.** A mutant made a late load call `applyFastSessionSelection` for its thread when it was no longer selected. The log showed it ran for C after the gate was removed. Main's state for the window stayed on B, and the page did not change once. Spike 6 confirms the projection finding in Context. The scenario's "late load" check still guards the real risk: it is the check that caught spike 3.
7. **No regressions in the related suites.** With both changes, `tests/core/instant-thread-selection.spec.ts` passed 9 of 9. `tests/core/runtime-process.spec.ts` passed 42 of 43. The failing test, "queued messages go back to the composer after a crash and are not sent", also failed 3 of 3 times on unchanged `HEAD`. It is a failure that already exists, not part of this change. The backlog tracks it as TASK-327, under TASK-364.
8. **Test wait signal.** After the gate is removed, C's commands appear in main's state about 0.5 s later. That happens at the end of C's `ensureSessionReady`. Before the removal they are absent. The test waits for them, then 1 more second, before its final checks.

## Goals / Non-Goals

**Goals:**

- Selecting a thread whose pi is starting never holds the window queue.
- The selected thread's history still loads and reaches the window once pi is ready.
- A late load never replaces a newer selection.

**Non-Goals:**

- Renderer loading UI (TASK-204.4).
- Showing history before pi is ready.
- Timeouts when pi never starts.
- Multi-window behaviour beyond what the code gives today (see Risks).

## Decisions

1. **`selectSessionFast` starts the hydration and does not await it.** Inside `withErrorHandling`, it calls `this.applyFastSessionSelection(sessionRef)`, then `this.startSelectedSessionHydration(sessionRef)`, then returns `structuredClone(this.state)`. This reuses the existing helper, its epoch guard and its error handler, with no new function. The default `markViewed` of the helper is `true`, the same as today.
2. **`publishTranscript` forgets a sent transcript of another thread.** Before it awaits `getSelectedTranscriptForView(view)`, it reads `view = this.viewForWindow(window)`. If the last sent record exists and its `workspaceId` or `sessionId` differs from the view's selection, it deletes the record. The next push for the view's thread is then a full push. A full push is always safe; it costs only bytes. Every state push is followed by `publishTranscriptSoon`, so this check runs for every selection change the window sees. Dropped alternative: clearing the record in `pushState` and `runImmediateStateAction`. That is two places instead of one, for the same effect.
3. **Hydration errors keep their existing path.** `startSelectedSessionHydration` sends a failure to `handleSelectedSessionHydrationError`. That handler always records the thread's error. It sets the window error only while the thread is still the current selection. So the error still shows, and it does not reach a newer selection. The difference: the error now comes with a later state push, not in the select answer. Callers that read `lastError` from the answer, such as the extension action `selectThread` in `register-desktop-ipc.ts`, no longer see a load error there.
4. **The checks read main's state.** The renderer shows Settings and the new header at once, so screen checks cannot see the hold (spike 1). The tests poll `getDesktopState(window)`, which is not queued.
5. **Test 2 orders the loads.** With one gate for all runtimes, the order of two held loads is random. So test 2 makes B ready first, then holds only C. C's load is then sure to end after the newer selection of B.

## Review bar

The scenario checks prove, through the real Electron app in the core lane:

- With the gate held, main's state for the window reaches the Settings view within 5 seconds after a thread was selected, so the selection does not hold the queue.
- The held thread's history reaches the window after the gate is removed, with no new selection.
- After B, then C with pi held, then B again: main selects B within 5 seconds, B's history shows, and C's late load changes neither the header nor the transcript.

They leave out (accepted risk):

- Other queued actions besides Settings and selection. They share the same queue, so one free queue frees them all.
- Notification, extension action and extension view selections. They call the same `selectSessionFast` and get no test of their own.
- A hydration error after the gate is removed. The start gate has no way to make one thread's start fail. The code path is the existing, unchanged handler.
- Multi-window cases (see Risks).
- Rendering details of "Loading history..." beyond its presence.

## Risks / Trade-offs

- [A user switches to a second window before the thread's pi is ready] -> Main's store then holds the second window's view, so the late load returns early through the epoch guard. Its transcript is in the cache, but the first window gets no push. The history shows when the first window selects the thread again, or when a focus reconcile publishes it. Before this change, the queue deferred the window switch instead. This is accepted for this change.
- [Two loads of one thread at once] -> Safe: the subscription check has no await, and the driver dedupes `openSession` (see Context).
- [A select answer no longer carries a load error] -> The error still arrives with the next state push, as a thread error (Decision 3).
- [One extra full transcript push after some switches] -> Only when the window's thread changed, which is when the renderer dropped its record anyway.
