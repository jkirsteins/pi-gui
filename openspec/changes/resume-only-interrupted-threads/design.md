## Context

Today (code pointers are at the base of this change):

- When a question card opens, the driver writes a mark in `catalogs.json` -> `openQuestions[sessionKey]` (`packages/pi-sdk-driver/src/session-supervisor.ts`, `createDialogPromise` and `recordQuestion`). An answer, a close, an abort or a timeout removes it. A card still open when its session closes keeps its mark, because `recordQuestion` returns early once `record.closed` is set.
- At launch, `app-store.ts` `initialize` calls `takeOpenQuestions()`, which removes every mark, and then `reaskCutOffQuestions`, which sends each waiting thread the `cutOffQuestionsNotice` (`apps/desktop/electron/conversation/cut-off-questions.ts`) with `alwaysQueue: true`. The driver starts a run for it. A lead then calls `set_stage` again, runs its gates and shows a new card.
- At launch, every catalog session with status `running` is set to `idle` (`markCatalogIdle`). Nothing continues. `reportInterruptedChildRuns` (`orchestration/app-store-orchestration.ts`) then sends each parent an `interrupted` notice, which wakes the parent.
- The quit prompt counts `status === "running"` threads (`runningThreadCount`), which includes threads blocked on a card. `pauseForQuit` waits for all of them. A card-blocked thread never ends its step, so "Pause and quit" hangs until someone answers.
- The epic workflow keeps its `relayed` and `mirrored` sets in memory, so a card asked again after a launch is relayed and recorded again.

The user's decisions (confirmed in discuss): a card-waiting thread comes back idle with its card shown again and no run; its answer goes to the thread as a message; a thread cut off mid-step continues by itself; idle stays idle; paused trees stay paused; the quit prompt counts only working threads; repeated restarts give one card and no runs; the workflow thread is not woken by a re-relayed card.

## Goals / Non-Goals

**Goals**

1. After launch, only threads cut off mid-step continue. Card-waiting threads show their card again with no run. Idle threads and paused trees start nothing.
2. The answer to a card shown again reaches its thread as a message. A tool that asks the same card again gets that answer without a second card, so a lifecycle lead moves on after one approval.
3. The quit prompt and Pause and quit ignore card-waiting threads.
4. The same result on every launch.

**Non-Goals**

- Pause and Resume in a running session, scheduled tasks, how cards look in a running session.
- A runtime process crash while the app runs: its threads still become idle and its cards still close (`runtime-recovery`). They are not shown again until the next app launch.
- Desktop notifications for cards shown again, and the sidebar quick-answer buttons of a merge card shown again (the record does not keep `quickAnswer`, so a restored merge card is answered in the thread view).
- A turn limit check for continued runs beyond what the turn gate already does.

## Decisions

### 1. Marks stay until the card shown again closes

`packages/catalogs`: replace `takeOpenQuestions()` with `listOpenQuestions(): Promise<{ sessionRef: SessionRef; requestIds: string[] }[]>`. It reads and writes nothing. Remove `takeOpenQuestions` from `storage.ts`, `json-catalog-store.ts` and every caller. `setQuestionOpen` stays, and stays in the runtime's remote catalog list.

Why: a mark is the only record that a card waits. Keeping it until the card closes makes every launch give the same result.

### 2. A question record keeps `askUser`; a restored answer is marked

`packages/session-driver/src/transcript.ts`:

- `QuestionRecordQuestion` select gets `readonly askUser?: true`. `questionOf(request)` sets it when `request.askUser === true`.
- `packages/pi-sdk-driver/src/session-supervisor-utils.ts` `parseQuestionRecordQuestion` keeps `askUser: true` when the saved value has it.
- An outcome entry may carry `restored: true` in its data: `{ requestId, outcome, restored: true }`. Only the restored path (Decision 4) writes it, and only for a `picked` outcome. Projection ignores it.

Why: without `askUser`, a restored `ask_user` card of a workflow lead is not a workflow question (`isWorkflowQuestion` in `contracts/workflow-cards.ts`), so `answer_subtask_question` would refuse it.

### 3. Requests carry `restored`

`HostUiRequest` select and confirm (`packages/session-driver/src/types.ts`) get `readonly restored?: boolean`. `SessionExtensionDialogRecord` inherits it. The renderer draws a restored card exactly like a live one.

### 4. The driver shows a card again from its record

New driver method on `SessionDriver`, `PiSdkDriver`, `SessionSupervisor`, `RuntimeDriver` (`forSession`) and the process protocol method list:

```ts
/** Shows again the marked questions of the thread that no user message follows; clears the other marks. */
restoreQuestions(sessionRef: SessionRef, requestIds: readonly string[]): Promise<readonly string[]>;
```

In `SessionSupervisor`:

1. `ensureRecord(sessionRef)`.
2. Read the branch (`sessionManager.getBranch()`). Pick the ids with the rule of today's `cutOffQuestions`, moved into `session-supervisor-utils.ts` as `restorableQuestionIds(branch, requestIds): string[]`: walk from the newest entry back; stop collecting at the first user message; collect a question record whose asked half is in `requestIds` and that has no outcome entry. Keep transcript order.
3. For each id not picked: `catalogs.sessions.setQuestionOpen(ref, id, false)`.
4. For each picked id that is not already in `record.pendingHostUiRequests`: build the request from the asked half: `{ kind: "select", requestId, title, options, askUser?, restored: true }` or `{ kind: "confirm", requestId, title, message, tabs?, restored: true }`. Add the id to a new `record.restoredRequestIds: Set<string>`. Register it in `record.pendingHostUiRequests` with a `resolve` that runs `closeRestored(record, requestId, question, response)`, and emit it with `emitHostUiRequest`.
5. Return the picked ids.

`closeRestored` does nothing when `record.closed` is true (a session close keeps the mark, as for a live card). Otherwise it:

- removes the id from `pendingHostUiRequests` and `restoredRequestIds`;
- writes the outcome with `recordQuestion(..., outcome, { markOpen: true, restored: outcome.type === "picked" })` (add the `restored` option; it adds `restored: true` to the entry data). `markOpen: true` makes `recordQuestion` clear the mark;
- when the outcome is `closed`, calls `startQueuedMessageWhenIdle(record)`.

The transcript shows the record with no outcome while it is pending, because projection already treats ids in `pendingHostUiRequests` as open.

`startQueuedMessageWhenIdle` returns at once while `record.restoredRequestIds.size > 0`. This holds every queued message behind a card shown again, as a live card does.

### 5. The same card asked again takes the restored answer

In `createDialogPromise`, after `const question = questionOf(request)` and before the recorder, call a new `restoredAnswerFor(record, question)`. It:

1. Reads the branch entries in order.
2. Maps each asked half by request id.
3. Takes each outcome entry with `restored: true` and a `picked` outcome as a candidate, with the question of its asked half.
4. Drops a candidate when any asked half after its outcome entry has the same question.
5. Returns the newest remaining candidate whose question is the same as `question`.

"Same" is `isDeepStrictEqual(normal(a), normal(b))`, where `normal(q) = parseQuestionRecordQuestion(JSON.parse(JSON.stringify(q)))`, so a live question and a saved one compare in one form.

When a candidate is found: write the asked half (`markOpen: false`) and the outcome (`markOpen: false`), emit no host request, and resolve with `parseResponse` of `{ requestId, value: option }` for a select or `{ requestId, confirmed: option === "Confirm" }` for a confirm. Because the new asked half has the same question, the candidate is used up.

Why the full content: the user approves exactly what they saw. If the specs changed, the design card differs and is shown again. Spike 2 shows the design approval card is the same across two `set_stage` calls on unchanged files.

### 6. The answer goes to the thread as a message, after the card closes

New module `apps/desktop/electron/conversation/restart-resume.ts` replaces `cut-off-questions.ts`:

```ts
export const STOPPED_NOTE = {
  customType: "pi-gui:stopped-resumed",
  text: "Resumed after pi-gui stopped: the current step was cut off before it finished.",
} as const;

export function restoredAnswerText(title: string, option: string): string {
  const heading = splitQuestionTitle(title).heading;
  return [
    "The user answered a card that was still open when pi-gui stopped.",
    `Card: ${JSON.stringify(heading)}`,
    `Answer: ${JSON.stringify(option)}`,
    "pi-gui closed the card when it stopped. A tool result that says the user closed, declined or did not approve it is wrong.",
    "If one of your tool calls asked this card, call that tool again with the same input. The same card then takes this answer at once and is not shown to the user again. Otherwise act on the answer.",
  ].join("\n");
}
```

`ThreadMessageDetails` (`packages/session-driver/src/thread-message.ts`) gets `readonly restoredAnswer?: { readonly title: string; readonly option: string }`. Its reader keeps it when both are strings.

`app-store.ts` gets one method that every card answer goes through:

```ts
private async respondToCard(sessionRef: SessionRef, response: HostUiResponse): Promise<void>
```

It finds the dialog in `pendingDialogs` first, removes it (`removePendingExtensionDialog`) and its timeout, then calls `driver.respondToHostUiRequest`. When the dialog has `restored` and the response has `value` or `confirmed`, it then calls `conversationOwner.deliverBackgroundInstruction(sessionRef, restoredAnswerText(dialog.title, option), { startedBy: "user", threadMessage: { id: randomUUID(), kind: "message", appSender: { kind: "pi-gui" }, restoredAnswer: { title: dialog.title, option } } })`, where `option` is the value, or "Confirm" or "Cancel". Use it in `sendHostUiResponse`, `answerDialog` and the loop in `cancelPendingDialogsForSession`. The composer, quick answers, the phone and `answer_subtask_question` all reach one of these.

In `deliverBackgroundInstruction` (`app-store-composer.ts`), a thread with an open restored dialog is `queueOnly`, like a paused tree. Add `hasRestoredCard(sessionRef): boolean` to the composer host (true when `pendingDialogs` has a dialog with `restored`). The answer itself is not held, because the dialog is removed before it is delivered. A paused tree still queues the answer until Resume.

### 7. Launch: restore, then continue the cut-off threads

In `initialize`, after `threadPauses.load()`:

1. `marks = await catalogStore.sessions.listOpenQuestions()` (on error: log and use `[]`).
2. `cutOff` = refs of catalog sessions with status `running` and no `archivedAt`, read before `markCatalogIdle` (which stays).
3. Replace the `reaskCutOffQuestions` and `reportInterruptedChildRuns` calls with `void this.restoreAndContinue(marks, cutOff)`:

```ts
private async restoreAndContinue(marks, cutOff): Promise<void> {
  const waiting = new Set<string>();
  await Promise.all(marks.map(async ({ sessionRef, requestIds }) => {
    try {
      await this.ensureSessionReady(sessionRef);
      const restored = await this.driver.restoreQuestions(sessionRef, requestIds);
      if (restored.length === 0) return;
      waiting.add(sessionKey(sessionRef));
      this.threadPauses.forget(sessionRef);
    } catch (error) { console.error("[app-store] showing a card again failed", error); }
  }));
  const continuing = cutOff.filter((ref) => !waiting.has(sessionKey(ref)) && !this.threadPauses.isPaused(ref));
  for (const ref of continuing) void this.continueCutOffRun(ref).catch(...log...);
  await this.orchestrationOwner.reportInterruptedChildRuns(new Set([...waiting, ...continuing.map(sessionKey)]));
}
```

`continueCutOffRun(ref)`: `ensureSessionReady(ref)`, then wait for the turn gate as an `"agent"` start (the same request `passTurnGate` makes), then `driver.resumeAfterPause(ref, STOPPED_NOTE)`. Release the turn on an error. `resumeAfterPause` already saves and shows the note, holds waiting thread messages after it, and works on a session reopened by a new process (Spike 1).

`ThreadPauseOwner.forget(ref)`: delete the thread from its tree's listed threads and save the trees. The tree stays paused. So Resume does not continue it with a note, and its queued answer reaches it on Resume like any queued message of a paused tree.

`reportInterruptedChildRuns(store, skip: ReadonlySet<string>)`: leave out every child whose session key is in `skip`. Their `noticeDue` stays; `runSeen` is false after a restart (`toPersistedOrchestrationChildren`), so the notice comes when the continued run, or the run the answer starts, ends.

### 8. A graceful quit keeps working threads marked running

Spike 1 shows that `closeSession` writes `status: "idle"` to the catalog when the runtime closes its sessions at quit. So after "Quit now" the catalog alone cannot tell a cut-off thread. In `main.ts`'s quit flush, before anything is awaited, take `const working = quittingStore.workingThreadRefs()`. Chain `quittingStore.shutdownRuntimes(RUNTIME_QUIT_BUDGET_MS).then(() => quittingStore.markCatalogRunning(working))` in place of the bare `shutdownRuntimes` call. `markCatalogRunning(refs)` upserts each catalog entry with `status: "running"`. Every catalog write goes through main's catalog store, so nothing overwrites it after the runtimes have exited. A kill and a crash already leave `running`.

### 9. Working threads for the quit prompt

`app-store.ts`: `workingThreadRefs(): SessionRef[]` lists sessions with `status === "running"` whose `pendingDialogs` hold no question dialog (`isQuestionDialog`; a workflow lead's cards count too). `workingThreadCount()` replaces `runningThreadCount()` in `main.ts` (prompt and `before-quit`). `pauseForQuit` sets `quitWait` from `workingThreadRefs()` and calls `threadPauses.pauseAll(workingThreadRefs())`. `ThreadPauseOwner.pauseAll(threads?: readonly ThreadRef[])`: with `threads`, it pauses only the not-paused top-level trees of those threads; without, it works as today. The prompt texts stay.

A card-waiting thread in a tree that is paused is still asked to pause (unchanged). It ends listed as cut off; Decision 7's `forget` drops it after launch.

### 10. The epic workflow skips restored cards

`workflows/app-store-workflows.ts`: in `relayQuestions`, skip a dialog with `restored` (it was relayed before the quit). In `mirrorLeadQuestions`, for a dialog with `restored` that is not in `mirrored`, add it to `mirrored` without writing a record (the question half was written before the quit), so `mirrorLeadOutcome` still writes its outcome.

### 11. The lifecycle plugin acts on a restored merge answer

`plugins/lifecycle/extensions/lifecycle.ts`: add `pi.on("message_end", ...)`. When the thread is a lead (`assignment.kind === "role" && assignment.role === "lead"`), the place is active, the message has `role` "custom", `customType` `THREAD_MESSAGE_TYPE`, `details.appSender.kind` "pi-gui" and `details.restoredAnswer`, and the first line of `restoredAnswer.title` matches `/^PR #(\d+) is ready\. Merge it\?$/`: for "Merge and archive" or "Merge, keep open" write `mergeApproval: { pr: N, archive: option === "Merge and archive" }` to the state; for "Not yet" remove `mergeApproval`. Send no message: the pi-gui message already starts the run and says what the user chose. `set_stage` to done then applies with no Done card, as it does after the live card.

## Spikes

Run in a throwaway copy (`/tmp/spike-resume`, `git archive HEAD`, `pnpm install --offline`), not in the worktree.

1. **Graceful close and resume** (`packages/pi-sdk-driver` with the `thread-pause.test.mts` fixture). A session ran a tool that waited; the catalog said `running`. After `driver.closeSession` (what the runtime does at quit), the catalog said `idle` and the session file held a tool result "aborted by stop". A second driver on the same files then ran `resumeAfterPause` with a note; the model got one request with the user message, the tool call, its result and the note (as a user message). Result: a graceful quit loses the `running` status (Decision 8 needed); resume after a restart works with the existing method (Decision 7).
2. **Design card is the same on a second `set_stage`** (`plugins/lifecycle/src/ask.ts` `designSummary` and `designTabs` over two `snapshotChange` copies of an archived change). The title, message and three tabs were deep-equal. Result: Decision 5 can match the approval card exactly.
3. **Kill mid-tool** (code reading, not run). After a kill the session file can end with a tool call and no result. `@earendil-works/pi-ai` `dist/api/transform-messages.js` inserts "No result provided" for an orphaned tool call before each request, and today's passing test "a choice open when the app is killed is asked again after launch" continues such a session. Result: a killed thread can be continued.
4. **Extensions see the pi-gui message** (pi docs `extensions.md`: `message_end` fires for custom messages with the message). Result: Decision 11 can read `details.restoredAnswer`.

## Risks / Trade-offs

- [A Done card whose body differs on the second `set_stage` (the lead passes a new summary) is shown again] -> The user answers it once more. Safe: a different card is never answered for them.
- [Launch starts runtime processes for waiting and cut-off threads] -> The window still does not wait. This is what the user asked for.
- [A card answered while its runtime is dead after a crash] -> The card is gone after a runtime crash, as today; it comes back at the next launch.

## Review bar

The scenario checks prove:

- Driver: a card is restored from its record with the same id and content and the `askUser` mark; only questions no user message follows come back; marks stay until the restored card closes; an answer is recorded and marked restored; the same card asked again is answered once with no host request; a changed or a dismissed card is not answered.
- Desktop, real Electron with a scripted model: after a kill, only the cut-off thread gets a request, with the note once; a waiting thread shows its card and record and gets no request; a quit with only a waiting thread shows no prompt; a second launch shows one card and still no request.
- Desktop: the answer to a restored confirmation with tabs reaches the model as a pi-gui message; a message sent meanwhile waits and arrives once after it; the tool asked again gets "approved" with no card.
- Desktop: after "Quit now" a cut-off child continues and a card-waiting child keeps its card with no request; the parent gets no notice at launch, then exactly one `completed` notice per child: when the continued run ends, and when the run started by the card's answer ends.
- Desktop: the quit prompt counts one working thread among card-waiting ones; Pause and quit exits without an answer; the paused tree's card thread keeps its card, its answer waits, and Resume delivers it without the cut-off note; a card thread outside the tree is not paused.
- Unit: the workflow owner neither relays nor records a restored card again, still answers it, and records its outcome. Lifecycle: a restored merge answer writes or removes the merge approval, and nothing else does.

Not verified (accepted risk): a real lifecycle lead through a real `set_stage` with the independent check (the project tool `approve_design` stands in for it; Spike 2 covers the card identity); restored cards in the workflow board UI; the turn limit for continued runs; desktop notifications; the order of the answer and typed text sent with it on a restored card.
