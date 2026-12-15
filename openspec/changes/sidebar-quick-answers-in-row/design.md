## Context

The lifecycle plugin marks two cards as quick answers (`quickAnswer: true`): the merge card "PR #N is ready. Merge it?" (Merge / Not yet) and the archive card "Task done. Archive this thread?" (Archive task / Keep open). With the experimental switch on, `QuickAnswer` in `apps/desktop/src/features/threads/sidebar.tsx` draws the card as a separate block after the row element (`.session-row__quick-answer` in `apps/desktop/src/styles/sidebar.css`).

Today a click runs `answerQuickQuestion` in the sidebar, which calls `respondToHostUiRequest`. Main's `AppStore.respondToHostUiRequest` removes the dialog and emits state before it calls the runtime. So the question vanishes at once. The outcome comes later and on its own path:

- "Merge": the plugin sends a `merge-approved` message that starts a lead turn. The lead merges with gh.
- "Archive task": the plugin emits `pi-gui:archive-task`. The orchestration runtime calls the bridge `archiveTask` in `apps/desktop/electron/main.ts`, which runs `store.archiveSession`. That call reports a failure only as `lastError`, and the orchestration runtime only logs it. No card comes back.
- "Keep open" and "Not yet": nothing follows.

## Goals / Non-Goals

Goals: the question shows inside its row; after a click the row shows the chosen answer and progress until the outcome lands, then settles in one step; a failed archive shows the failure and asks again.

Non-goals: the in-thread card (TASK-342), new quick-answer card types, which dialogs qualify, the experimental switch.

## Decisions

### 1. Layout: the group is a grid item of the row

`.session-row` is already a grid (`var(--thread-disclosure-width) minmax(0, 1fr) auto`). The quick-answer group moves inside the row `div`, after the `session-row__select` button, the backlog button and `session-row__trailing`. It gets `grid-column: 2 / -1; grid-row: 2`, so it sits under the title and spans the body and trailing columns. The question stays one line with ellipsis, and the full title stays in its `title` tooltip. Remove the old padding that lined the block up with the row. Because the group is a descendant of the row, the row's `:hover`, `:focus-within` and `--active` styles cover it. Option buttons keep `event.stopPropagation()`. A click elsewhere in the group bubbles to the row and opens the thread, like a click anywhere else on the row.

In `apps/desktop/src/styles/actions.css`, the rule `.session-row:has(.action-indicator--labelled)` widens the row grid while a pin or archive shows its labelled progress. Narrow it to `.session-row:has(> .session-row__trailing .action-indicator--labelled)`. Otherwise the quick answer's labelled spinner, now inside the row, would also match it and change the row's grid columns.

The quick answer's failure alert (decision 6) is also a grid item of the row, right after the group, with the same columns.

### 2. Progress text comes from the sender

A new select option `quickAnswerProgress?: Readonly<Record<string, string>>`:

- `packages/session-driver/src/types.ts`: add it to the `select` HostUiRequest, next to `quickAnswer`.
- `packages/pi-sdk-driver/src/session-supervisor.ts` (`select` in `createExtensionUiContext`): forward it only when `quickAnswer` is true and every value is a string.
- Main stores the request as the dialog record, so no main change is needed for it. `QuickAnswerDialog` in `apps/desktop/contracts/question-dialogs.ts` carries it.
- `plugins/lifecycle/extensions/lifecycle.ts`: the merge card passes `quickAnswerProgress: { Merge: "Merging..." }`. The archive card passes `quickAnswerProgress: { [ARCHIVE_OPTION]: "Archiving..." }`.

The renderer shows `dialog.quickAnswerProgress?.[option] ?? "Answering..."`. Main uses the same map to decide whether to wait for an outcome (decision 3). The option text is never matched in app code.

### 3. Main: `answerQuickQuestion` returns when the outcome lands

New IPC channel `desktopIpc.answerQuickQuestion(workspaceId, sessionId, response)`, wired like `respondToHostUiRequest`: `contracts/ipc.ts`, `electron/preload.ts`, and `register-desktop-ipc.ts` with the `immediate` wrapper (not the window action queue, so a long wait blocks nothing) and `expectHostUiResponse`. It calls a new `AppStore.answerQuickQuestion(sessionRef, response)`:

1. Find the pending dialog by `requestId`. If its `quickAnswerProgress` has text for `response.value`, register an outcome waiter for the session before the runtime call.
2. Call the existing private `answerDialog(sessionRef, response)`. It calls the runtime first and removes the dialog only after success, so a failed call keeps the card. On failure, drop the waiter and return `this.withError(error)`.
3. Without a waiter, return `this.refreshState({ clearLastError: true })`. With one, await it: on success return `refreshState`, on failure return `this.withError(message)`.

The in-thread card keeps `respondToHostUiRequest`, unchanged.

### 4. Main: when a waiter settles

Keep the waiters in `AppStore`: `Map<sessionKey, { sawRunning: boolean; settle(error?: string): void }>`. One per session; a new waiter for the same session first settles the old one as success. A waiter settles:

- with success when main applies a session update for that session that shows `status !== "running"` after one that showed `"running"` since the waiter started (set `sawRunning` on a running update). This is the end of the turn that "Merge" starts.
- with success when the session is archived: in `archiveThreads` (`apps/desktop/electron/workspace/app-store-workspace.ts`), after `driver.archiveSession(sessionRef)`, call a new host method `settleQuickAnswer(sessionRef)`.
- with the error when the task archive fails (decision 5).

Spike 1 shows why the run's end is the right moment: pi runs the extensions' `agent_settled` handlers before the driver publishes the settled run. So the plugin's rename and its new card reach main no later than the run's end.

### 5. Task archive reports failure; test hooks

In `main.ts`, the bridge `archiveTask` becomes:

```ts
archiveTask: async (ctx) => {
  await store.initialize();
  const sessionRef = sessionRefFromExtensionContext(ctx);
  const window = windowOwner.windowShowingSession(sessionRef) ?? windowOwner.active();
  const gate = taskArchiveGate;          // test hook, undefined outside tests
  if (gate) await gate.held;
  const state = await withActionErrorScope(() =>
    windowOwner.runStateAction(window, () =>
      gate?.failWith !== undefined
        ? store.withError(new Error(gate.failWith))
        : store.archiveSession(sessionRef),
    ),
  );
  if (state.actionError !== undefined) {
    store.settleQuickAnswer(sessionRef, state.actionError);
    throw new Error(state.actionError);
  }
},
```

Three hooks join `__PI_APP_TEST_HOOKS`. `holdTaskArchive()` sets `taskArchiveGate` to a new held gate, and `releaseTaskArchive(failWith?: string)` clears it, stores `failWith` on it and releases it. With `failWith`, the failure goes through `store.withError` inside the same window action, so the test exercises the same `actionError` path as a real store failure (spike 2). `failNextRuntimeAnswer(message)` calls a new `AppStore.failNextRuntimeAnswerForTest(message)`, next to the other `...ForTest` methods. It replaces `this.driver.respondToHostUiRequest` on the driver instance with a function that first puts the original method back and then throws `new Error(message)`. So the failure happens at the runtime boundary, and the store's own code runs unchanged (spike 5).

In `orchestration-runtime.ts`, the `archiveTaskEvent` handler's `catch` also emits `pi.events.emit(archiveTaskFailedEvent, { sessionId })` with a new exported constant `archiveTaskFailedEvent = "pi-gui:archive-task-failed"`.

In the lifecycle plugin, move the archive offer out of its `agent_settled` handler into `offerArchive(ctx)`, and remember the last `ctx` there. A `pi.events.on("pi-gui:archive-task-failed", ...)` handler checks that `sessionId` is this thread's own id and calls `offerArchive` with the remembered ctx when `shouldOfferArchive` (with `aborted: false`) allows it (spike 3).

### 6. Renderer: pending entry, tracker key and the row

- `action-keys.ts`: add `quickAnswerKey(workspaceId, sessionId)`. The sidebar uses it instead of `hostUiResponseKey`, so a failure stays shown when the card comes back with a new request id.
- `sidebar.tsx`: `answerQuickQuestion(thread, dialog, option)` puts `{ dialog, option }` into a new state map `answering` (keyed by `sessionThreadKey(thread)`) before it starts, runs `runStateAction({ key: quickAnswerKey(...), label, run: () => api.answerQuickQuestion(...) })` with `label = dialog.quickAnswerProgress?.[option] ?? "Answering..."`, and removes the entry in `finally`. `ThreadListContext` carries `answering`.
- The row shows `answering` entry first, else `thread.quickAnswer`, under the existing hide rules (switch, overlay, archived, collapsed folder, open thread). Key the group by the shown dialog's `requestId`, as now, so the replacement-card guard still holds.
- While an entry exists, the group renders the entry's question and options; the chosen option has `aria-pressed="true"`; both options are disabled; the group has `aria-busy="true"` and `aria-label={`${heading} ${label}`}`; it holds `<ActionPendingIndicator statuses={statuses} showLabel />`. Without an entry the group is named by the heading only.
- `<ActionErrorAlert>` for the `quickAnswerKey` statuses renders right after the group inside the row, also when no group shows.

The entry bridges the gap between main removing the card and the outcome. It is renderer state, so another window or a reloaded renderer shows the row without progress until the outcome lands (accepted risk).

## Spikes

All in a throwaway clone at `/tmp/spike-351` (branch `jk` at f6487fc7, `pnpm install`, real Electron, the lifecycle plugin and the scripted provider from `sidebar-quick-answers.spec.ts`).

1. Merged path. A spike test wrote `stage: "done"` into the task state file before the click on "Merge", held the reply to the approval, and logged the lead row on every DOM mutation (`indicator|title|badge|group`) plus main state every 150 ms. Result, two runs alike:
   - `waiting|Quick task|Ready|PR #21 is ready. Merge it?` (before the click)
   - `ready|Quick task|Ready|-` about 30 ms after the click: today the question vanishes with nothing shown. This is the bug.
   - `running|Quick task|Merged|-`: the merge turn starts and the plugin's `before_agent_start` renames the lead to "[Merged] Quick task".
   - `none|Quick task|Merged|Task done. Archive this thread?` after the release, in one DOM commit: the run's end and the new archive card arrive together. Main state never showed idle without the card.
   So writing the state file before the click is a faithful stand-in for the lead's merge and set_stage, and the archive card lands no later than the run's end. Reading pi 1.8.0 `agent-session.js` `_emitAgentSettled` confirms the order: it awaits the extensions' handlers, then emits `agent_settled` to the driver, and the driver queues host UI requests and session updates on one per-session queue.
2. Held and failing task archive. The spike added `holdTaskArchive` / `releaseTaskArchive(failWith)` hooks and the `withActionErrorScope` wrapper of decision 5. Result: while held, main had no pending dialog, the lead had no `archivedAt`, and its row was listed. After the failing release, the wrapper saw `actionError` "forced archive failure", the lead stayed unarchived, and no card came back.
3. Asking again. With the orchestration runtime emitting `pi-gui:archive-task-failed` and the plugin offering the archive card again with the ctx saved at `agent_settled`, the failing release left one pending dialog with a new request id.
4. Test helpers, read in `apps/desktop/tests/helpers/electron-app.ts`: `slowMainIpc({ holdReply: true })` runs main's handler at once and holds only the reply, which the Keep open scenario needs. Playwright's `getByRole(..., { name })` matches a substring by default, so the existing locators by question still find the group while its name has the progress text added.
5. Runtime failure of the answer. A store test method replaced the driver's `respondToHostUiRequest` once with a throwing function, and the user clicked "Keep open" in the sidebar. With today's order (main removes the card, then calls the runtime) the card vanished and the row showed no group and no alert (2 runs). With the order of decision 3 (`answerDialog`: runtime first, then remove the card) the same card stayed pending, the row showed the question and an alert "forced runtime failure", and a second "Keep open" reached the plugin (`archiveOffer: "kept"`). So the scenario fails on the wrong order and passes on the right one.

## Existing scenarios

- The scenarios "Merge from the sidebar sends merge-approved and closes the card" and "Archive task from the sidebar archives the lead" keep their names but get new steps and checks. Their tests are rewritten. The layout checks of the old merge test move to the new scenario "The quick answer is part of the thread row".
- The hidden and switch scenarios only change "under the lead's row" to "in the lead's row". Their tests change the `groupUnderRow` locator to a group inside the row.
- "A press on a quick answer does not answer the card that replaces it" and the replacement requirement's scenario keep their text. Their test holds and reads `desktopIpc.answerQuickQuestion` instead of `respondToHostUiRequest`.
- `action-feedback`, scenario "A held quick answer runs once and a failure shows under its group", keeps its text and still holds: the group stays busy with both buttons disabled and an "Answering..." status, and the alert is directly after the group. Its test in `remaining-responsive-actions.spec.ts` must hold `desktopIpc.answerQuickQuestion`. It fails the IPC call before main's handler runs. The new scenario "A runtime failure of a sidebar answer keeps the card and asks again" fails the call later, at the runtime boundary, after main's handler has started.
- `apps/desktop/tests/unit/remaining-action-calls.spec.ts` lists the IPC calls per file. Add `answerQuickQuestion` to its list and to `sidebar.tsx`, and drop `respondToHostUiRequest` from `sidebar.tsx`.

## Review bar

The scenario checks prove: the group is inside the row after the title and within its box; it shares the row's hover background and focus-within; after a click the row keeps the question with the chosen option pressed, both options disabled, `aria-busy`, the accessible name with the progress text, and the visible progress text, while main already closed the card; the row settles in one step (DOM recorder) for merge, archive and keep open; the merge outcome shows the new badge and the next card; a runtime failure of the answer keeps the card (same request id), shows the error after the group, and a second answer still reaches the plugin; a failed archive shows the error after the group and the question again with a new card, and a second try works; the lifecycle plugin's progress texts reach the row.

They leave out, as accepted risks:

- The look: spacing, colors, spinner animation, ellipsis.
- Progress text drawn in the same color as the background behind it, or covered by another element. The test check of visible progress text (tasks.md, review fix round 2) catches the label hidden, transparent, zero-sized, clipped, off screen, or hidden by a filter, clip path or mask. It does not compare the text color with the background, because that background is a mix of partly transparent layers (row hover, sidebar), and it does not hit-test, because tooltips and the pointer can cover the row for a moment in a correct app.
- The row's selected style together with a quick answer. It cannot occur: the area is hidden for the open thread, and other screens draw no selected row.
- A merge where the lead does not merge. It uses the same settle rule (the run's end) and is not tested on its own.
- A real store failure of the task archive. The hook fails inside the same window action through `store.withError`, so only the failure source differs.
- Another window, or a reloaded renderer, during a pending answer: it shows no progress.
- A turn that never starts after "Merge", or a lead that stays running: the row keeps "Merging..." until the run ends.

## Risks / Trade-offs

- TASK-342 changes the in-thread card at the same time. This change leaves `respondToHostUiRequest` and the in-thread card alone to keep the overlap small.
- A user message sent while "Merging..." shows would end the waiter at the end of that run. The plugin closes the merge card on any new run, so this only shortens the progress.
