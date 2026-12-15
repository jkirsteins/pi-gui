## Context

This design is based on `origin/jk` at 3f5f2f68. It replaces the first design, which was built on the archive card that jk removed (commits 7c435518 and 3b10d03d).

On jk, the lifecycle plugin marks one card as a quick answer: the merge card "PR #N is ready. Merge it?" with the options "Merge and archive", "Merge, keep open" and "Not yet" (`offerMerge` in `plugins/lifecycle/extensions/lifecycle.ts`). The card also takes a note in the thread. The Done card is not marked and stays out of scope.

What each option does on jk:

- "Merge, keep open" / "Merge and archive": the plugin writes `mergeApproval: { pr, archive }` to the task state and sends a `merge-approved` message that starts a lead turn. The lead merges and calls `set_stage` with stage done. Because the approval matches the merged PR, `set_stage` asks nothing and, for "Merge and archive", sets `archiveAfterRun`. At that run's `agent_settled`, the plugin emits `pi-gui:archive-task`. The orchestration runtime calls the bridge `archiveTask` in `apps/desktop/electron/main.ts`, which runs `store.archiveSession`. On failure that call only sets `lastError`, and the runtime only logs it.
- "Not yet": the plugin clears `mergeApproval`. Without a note nothing else happens. The sidebar sends no note.

On jk, `QuickAnswer` in `apps/desktop/src/features/threads/sidebar.tsx` draws the group as a block after the row and answers with `respondToHostUiRequest`. Main's `respondToHostUiRequest` removes the card before it calls the runtime, so the question vanishes at once. The in-thread card answers with `answerQuestionCard` (`apps/desktop/electron/conversation/app-store-composer.ts`), which also ends in `respondToHostUiRequest` for an option without text.

## Goals / Non-Goals

Goals: the question shows inside its row; after a click the row shows the chosen answer and progress until the outcome lands, then settles in one step; a failure shows in the row.

Non-goals: the in-thread card and the Done card; new quick-answer card types; which dialogs qualify; the experimental switch; a note field in the sidebar (a sidebar button answers with its option alone, as jk's spec says).

## Decisions

### 1. Layout: the group is a grid item of the row

Unchanged from the first design and already built on the branch. `.session-row` is a grid (`var(--thread-disclosure-width) minmax(0, 1fr) auto`). The quick-answer group moves inside the row `div`, after `session-row__select`, the backlog button and `session-row__trailing`, with `grid-column: 2 / -1; grid-row: 2`. The question stays one line with ellipsis, and the full title stays in its `title` tooltip. The three options wrap (`flex-wrap: wrap`). The row's `:hover`, `:focus-within` and `--active` styles cover the group. Option buttons keep `event.stopPropagation()`.

The failure alert (decision 6) is a grid item right after the group (`grid-row: 3`). It renders also when no group shows.

In `apps/desktop/src/styles/actions.css`, narrow `.session-row:has(.action-indicator--labelled)` to `.session-row:has(> .session-row__trailing .action-indicator--labelled)`. Otherwise the quick answer's labelled spinner would also match it and change the row's grid columns.

### 2. Progress text comes from the sender

- `packages/session-driver/src/types.ts`: add `quickAnswerProgress?: Readonly<Record<string, string>>` to the `select` HostUiRequest, next to `takesNote`.
- `packages/pi-sdk-driver/src/session-supervisor.ts`: forward it with the branch's `quickAnswerProgressOf(opts)`: only when `quickAnswer` is true and every value is a string.
- `apps/desktop/contracts/question-dialogs.ts`: keep the branch's helper `quickAnswerProgressText(dialog, option)`, which reads only the map's own entries (`Object.hasOwn`). Main and the renderer use only this helper. No other code indexes `quickAnswerProgress`.
- `plugins/lifecycle/extensions/lifecycle.ts`, `offerMerge`: add `quickAnswerProgress: { "Merge and archive": "Merging and archiving...", "Merge, keep open": "Merging..." }` to the options. "Not yet" has none.

The renderer shows `quickAnswerProgressText(dialog, option) ?? "Answering..."`.

"Merge and archive" shows one text for the whole wait, not "Merging..." and then "Archiving...". A second phase needs a new per-session field in the app state that main pushes to every window when the archive starts. The single text is honest for the whole wait, and the pressed option shows which choice was made.

### 3. The sidebar answers through `answerQuestionCard` with `untilOutcome`

No second IPC channel. jk's answer object `{ requestId, option?, text? }` gets an optional `untilOutcome?: boolean`:

- `apps/desktop/contracts/ipc.ts`: add it to the `answerQuestionCard` answer type.
- `apps/desktop/electron/ipc/request-validation.ts`, `expectCardAnswer`: read it with `expectOptionalBoolean(record.untilOutcome, "answer.untilOutcome")` and return `untilOutcome: true` only when it is true.
- `apps/desktop/electron/conversation/app-store-composer.ts`, `answerQuestionCard`: right after `pick` is built, `if (pick && !text && answer.untilOutcome) return store.answerQuickQuestion(sessionRef, pick);`. Add `answerQuickQuestion(sessionRef, response): Promise<DesktopAppState>` to `ConversationOwnerHost`.
- The in-thread card does not set the flag, so its path and `respondToHostUiRequest` stay unchanged.
- Remove the branch's `answerQuickQuestion` IPC channel (in `ipc.ts`, `preload.ts`, `register-desktop-ipc.ts`).

`AppStore.answerQuickQuestion` is the branch's method: it registers an outcome waiter when the option has progress text, calls `answerDialog` (runtime first, then remove the card, so a runtime failure keeps the card), returns `withError` on failure, and otherwise waits for the waiter.

### 4. When a waiter settles

The branch's waiter `{ sawRunning, settle }` gets one more field, `archiving: boolean`. One waiter per session.

- A session update for the session with status `running` sets `sawRunning`. A later update with another status settles the waiter as done, unless `archiving` is set.
- New `AppStore.noteTaskArchiveRequested(sessionRef)`: sets `archiving` on the session's waiter, if any. The bridge `archiveTask` in `main.ts` calls it as its first statement, before any `await`.
- `archiveThreads` (`app-store-workspace.ts`) calls `settleQuickAnswer(sessionRef)` after `driver.archiveSession`, as on the branch: done.
- The bridge `archiveTask` calls `settleQuickAnswer(sessionRef, error)` when the archive fails, as on the branch.

Spike 2 shows that main receives the archive request before it applies the run's end, so `archiving` is set in time.

If the lead does not merge, the run ends with no archive request, the waiter settles, and the row returns to normal. The plugin may then offer a new merge card, which the row shows.

### 5. A failed archive after "Merge and archive"

There is no card left to offer again: the merge is done and the stage is done. The waiter settles with the archive's error, the answer call fails with it, and the row shows the error as an alert inside the row. The pending entry ends, so the row returns to its Merged state with no question. The user can archive the thread with the row's own archive button, which already exists. Remove the branch's `archiveTaskFailedEvent` in `orchestration-runtime.ts` and the archive card offer in the plugin. They were built for the archive card, which jk removed.

### 6. Renderer

Already built on the branch; it changes only the call.

- `quickAnswerKey(workspaceId, sessionId)` in `action-keys.ts` is the tracker key.
- `sendQuickAnswer(thread, dialog, option)` puts `{ dialog, option }` into the `answering` map, runs `runStateAction` with `label = quickAnswerProgressText(dialog, option) ?? "Answering..."` and `run: () => api.answerQuestionCard(thread.workspaceId, thread.session.id, { requestId: dialog.requestId, option, untilOutcome: true })`, and removes the entry in `finally`.
- While an entry exists, the group renders the entry's question and options, with the chosen option pressed, all options disabled, `aria-busy="true"`, `aria-label={`${heading} ${label}`}`, and a labelled spinner. Key the group by the shown dialog's `requestId`, so the replacement-card guard still holds.
- `ActionErrorAlert` for the `quickAnswerKey` statuses renders right after the group inside the row, also when no group shows.

### 7. Test hooks and test lead

- Keep the branch's hooks: `holdTaskArchive()`, `releaseTaskArchive(failWith?)` and `failNextRuntimeAnswer(message)` (with `AppStore.failNextRuntimeAnswerForTest`). Add `taskArchiveHeld()`: true while an archive request waits at the hold. Tests poll it instead of guessing that the request arrived.
- In `sidebar-quick-answers.spec.ts`, the scripted provider answers the merge approval, once the release file exists, with a `set_stage` tool call `{ stage: "done", summary: "Merged PR #21." }`. It first writes the file `<userDataDir>/release.merged`. The fake `gh` prints the PR with `state: "MERGED"` while that file exists. After the tool result the provider replies with text, but only once the file `<userDataDir>/release.final` exists, so a test can check the row while the lead is still running after `set_stage` (review fix round 1, redesign). So the real plugin runs the real done approval and, for "Merge and archive", asks for the real archive (spike 1).

## Spikes

Spikes 1 and 2 ran in the throwaway clone `/tmp/spike-351` at `origin/jk` 3f5f2f68, in real Electron, with jk's `sidebar-quick-answers.spec.ts` lead, the provider and fake `gh` of decision 7, and a log in main of each `sessionUpdated`/`runCompleted` status and of the bridge `archiveTask` entry and end.

1. The scripted lead's `set_stage done` works. After "Merge and archive" the lead got an `archivedAt` and the row left the list. After "Merge, keep open" the lead was named "[Merged] Quick task", was idle, was not archived and had no card. The row log also showed jk's bug: after a click the question vanished with nothing shown, and in the archive case the row showed a plain "Merged" row for about 50 ms before it left.
2. Order in main, three runs: the archive request arrived 35, 32 and 56 ms before the session's first `idle` update, and the archive ended after it. pi awaits the extensions' `agent_settled` handlers, where the plugin emits the archive event, before it reports the settled run to the driver.

Carried over from the branch, which ran them on the first design. They test code this design keeps unchanged:

3. A held and a failing task archive through `holdTaskArchive` / `releaseTaskArchive` and the `withActionErrorScope` wrapper: while held, nothing is archived; on failure the wrapper sees `actionError`.
4. A runtime failure of the answer through `failNextRuntimeAnswer`: with main's `answerDialog` order (runtime first) the card stays and the row shows the alert; with `respondToHostUiRequest`'s order the card vanishes. jk's `respondToHostUiRequest` still removes first, which is why the sidebar needs `untilOutcome`.
5. The page-side check `progressTextShown` (review rounds 2 and 3): it returns "shown" for the real labels and catches the label hidden, transparent in any colour form (read through a 1x1 canvas), nearly transparent, zero-sized, clipped, off screen, or hidden by a filter, clip path or mask.
6. `slowMainIpc({ holdReply: true })` runs main's handler and holds only the reply. Playwright's `getByRole(..., { name })` matches a substring, so locators by question still find the group while its name has the progress text added.

## Existing scenarios

- jk's "Merge from the sidebar sends merge-approved and closes the card" keeps its name and gets new steps and checks. Its layout checks move to "The quick answer is part of the thread row".
- "Hidden for the open thread and in a collapsed folder" and "With the switch off a pending merge card stays out of the sidebar" change only "under the lead's row" to "in the lead's row". Their tests use a group inside the row.
- "The sidebar quick answer follows the replacement card" and "Only a lone marked select with two or three options qualifies" keep their text. The replacement test holds and reads `desktopIpc.answerQuestionCard` instead of `respondToHostUiRequest`.
- `action-feedback`, "A held quick answer runs once and a failure shows under its group", keeps its text. The alert is still directly after the group. Its test in `remaining-responsive-actions.spec.ts` holds `desktopIpc.answerQuestionCard`.
- `apps/desktop/tests/unit/remaining-action-calls.spec.ts`: in `features/threads/sidebar.tsx` replace `respondToHostUiRequest` with `answerQuestionCard`.

## Review bar

The scenario checks prove: the group is inside the row after the title and within its box; it shares the row's hover background and focus-within; after a click the row keeps the question with the chosen option pressed, all options disabled, `aria-busy`, the accessible name with the progress text, and the visible progress text, while main already closed the card; the progress lasts through the lead's turn and, for "Merge and archive", through the archive after the run ended; the row settles in one step (DOM recorder) for each option; the outcome shows the Merged badge, or the row's absence, or the plain row; a runtime failure keeps the card (same request id) and shows the error after the group, and a second answer works; a failed archive leaves the thread listed in its Merged state and shows the error in the row; the plugin's progress texts reach the row.

They leave out, as accepted risks:

- The look: spacing, colors, spinner animation, ellipsis, how the three buttons wrap.
- Progress text drawn in the same color as the background behind it, or covered by another element. The visibility check does not compare colors with the mixed background and does not hit-test, because tooltips and the pointer can cover the row in a correct app.
- The row's selected style together with a quick answer. It cannot occur: the area is hidden for the open thread.
- A merge approval where the lead does not merge. It uses the same settle rule (the run's end) and is not tested on its own.
- A real store failure of the task archive. The hook fails inside the same window action through `store.withError`.
- Another window, or a reloaded renderer, during a pending answer: it shows no progress.
- A turn that never starts after a Merge option, or a lead that stays running: the row keeps its progress until the run ends.

## Risks / Trade-offs

- The archive request must reach main before the run's end. It does today (spike 2), because the plugin emits it inside `agent_settled`. If a later change moved the archive after the run's end, the row would show the plain Merged row briefly before it leaves. The Merge and archive scenario would catch it.
- A user message sent while the progress shows ends the waiter at the end of that run. The plugin closes the merge card on any new run, so this only shortens the progress.
