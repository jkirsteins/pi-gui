## Context

This change is written against base branch `jk` (read with `git show origin/jk:<path>`). Line numbers below are from `origin/jk` at the time of writing. The worktree branch is behind `jk`; the implementer merges `origin/jk` first (task 0.1).

Today on `jk`:

- When a question card opens, the driver writes a mark in `catalogs.json` -> `openQuestions[sessionKey]` (`packages/pi-sdk-driver/src/session-supervisor.ts`, `createDialogPromise` and `recordQuestion`). An answer, a close, an abort or a timeout removes it. A card still open when its session closes keeps its mark: `closeSession` sets `record.closed` before `cancelPendingHostUiRequests`, and `recordQuestion` returns early once `record.closed` is set.
- At launch, `app-store.ts` `initialize` (about line 4560) reads the catalog sessions with status `running` (`wasRunning`), sets them idle (`markCatalogIdle`), and calls `takeOpenQuestions()`, which removes every mark. It then calls `reportInterruptedChildRuns()` (parents of cut-off children get an `interrupted` notice) and `tellCutOffThreads(cutOff, cutOffLeads)` (about line 5175). That sends each thread one pi-gui message chosen by `cutOffNotice` (`conversation/cut-off-questions.ts`): the "ask these questions again" notice when it has a cut-off question, else `CUT_OFF_TURN_NOTICE` when it is a running task lead, else nothing. The message is queued with `alwaysQueue: true`, so it starts a run.
- The quit prompt counts `status === "running"` threads (`runningThreadCount`, about line 3096), which includes threads blocked on a card. `pauseForQuit` (about line 3105) waits for all of them and pauses every running tree (`threadPauses.pauseAll()`).
- `workflows/app-store-workflows.ts` relays each open card that goes to an entry point's agent (`relayQuestions`, about line 281) and records each card for the user in its entry point (`mirrorQuestions`, about line 336). Both keep their "done" sets in memory only.
- The lifecycle merge card (`plugins/lifecycle/extensions/lifecycle.ts` `offerMerge`, about line 637) is not awaited. A Merge answer calls `joinMergeQueue` (about line 584), which writes `mergeApproval`, emits `MERGE_QUEUE_JOIN_EVENT` and sends a `merge-queued` message.

The lead's scope for this revision (from the discussion and the lead's scope change): fix the card problem only. Keep `jk`'s continue for cut-off leads and its notices for cut-off workers. Drop the mid-step resume of every thread.

## Goals / Non-Goals

**Goals**

1. A thread waiting on a card at quit comes back with its card shown again and no run, on every launch, until the card is answered or closed.
2. The answer reaches the thread as a message. A tool that asks the identical card again gets the answer at once, so a lead moves on after one approval.
3. A lead that shows a card again gets no cut-off message. A child that shows a card again does not wake its parent at launch.
4. The quit prompt and Pause and quit ignore threads that wait on a dialog.
5. The epic workflow does not relay or record a restored card again.

**Non-Goals**

- Continuing threads cut off mid-step that are not task leads.
- A runtime process crash while the app runs: its cards still close, as `runtime-recovery` says. They come back at the next launch.
- Desktop notifications for restored cards, and sidebar quick-answer buttons on a restored merge card (the record does not keep `quickAnswer`).
- `runtime-status` "The window never waits for pi" says no runtime starts at launch. `jk` already starts runtimes at launch for marked threads and cut-off leads, and this change keeps that. The requirement is not changed here (out of scope; flagged to the lead).

## Decisions

### 1. Marks are read, not taken

`packages/catalogs`: replace `takeOpenQuestions()` in `src/storage.ts` and `src/node/json-catalog-store.ts` with:

```ts
listOpenQuestions(): Promise<{ sessionRef: SessionRef; requestIds: string[] }[]>;
```

It returns copies of `state.openQuestions` values and writes nothing. `setQuestionOpen` stays, and stays in the runtime's remote catalog list.

### 2. Records keep `askUser` and `decisionType`; a restored answer is marked

`packages/session-driver/src/transcript.ts`:

- The select variant of `QuestionRecordQuestion` gets `readonly askUser?: true`. Both variants get `readonly decisionType?: string`.
- `questionOf(request)` sets `askUser: true` when `request.askUser === true`, and copies `request.decisionType` when it is a non-empty string.
- `packages/pi-sdk-driver/src/session-supervisor-utils.ts` `parseQuestionRecordQuestion` keeps `askUser: true` and a non-empty string `decisionType` when the saved value has them.
- An outcome entry may carry `restored: true`: `{ requestId, outcome, restored: true }`. Only `closeRestored` (Decision 3) writes it, and only for a `picked` outcome. Projection ignores it.

Why: `cardRoute` and `isWorkflowQuestion` read `askUser` and `decisionType`, so a restored card must route exactly like the live one.

`HostUiRequest` select and confirm (`packages/session-driver/src/types.ts`) get `readonly restored?: boolean`. Confirm also gets `readonly decisionType?: string` if `jk` lacks it. The renderer draws a restored card like a live one.

### 3. The driver shows a card again from its record

New method on `SessionDriver`, `PiSdkDriver`, `SessionSupervisor`, `RuntimeDriver` (through `forSession`) and the process protocol method list:

```ts
/** Shows again the marked questions of the thread that no user message follows; clears the other marks. */
restoreQuestions(sessionRef: SessionRef, requestIds: readonly string[]): Promise<readonly string[]>;
```

`SessionSupervisor.restoreQuestions`:

1. `const record = await this.ensureRecord(sessionRef)`.
2. Pick ids with `restorableQuestionIds(branch, requestIds): string[]`, a new function in `session-supervisor-utils.ts`. It is the rule of today's `cutOffQuestions`, run on session entries. Walk `sessionManager.getBranch()` from the newest entry back. Stop at the first user message. Collect each question record whose asked half has its id in `requestIds` and that has no outcome entry. Return them in branch order.
3. For each id in `requestIds` that was not picked: `await this.catalogs.sessions.setQuestionOpen(record.ref, id, false)`.
4. For each picked id not already in `record.pendingHostUiRequests`, build the request from the asked half: `{ kind: "select", requestId, title, options, askUser?, decisionType?, restored: true }` or `{ kind: "confirm", requestId, title, message, tabs?, decisionType?, restored: true }`. Add the id to a new `record.restoredRequestIds: Set<string>`. Put `{ resolve: (response) => this.closeRestored(record, requestId, question, response), reject: () => undefined }` in `record.pendingHostUiRequests`, and call `this.emitHostUiRequest(record, request)`.
5. Return the picked ids.

`closeRestored(record, requestId, question, response)`:

- When `record.closed` is true, do nothing (a session close keeps the mark, as for a live card).
- Remove the id from `pendingHostUiRequests` and `restoredRequestIds`.
- `const outcome = questionOutcome(response)`. Write it with `recordQuestion(record, manager, requestId, question, askedAt, outcome, { markOpen: true, restored: outcome.type === "picked" })`, where `askedAt` is the asked half's timestamp. Add the `restored` option to `recordQuestion`; it adds `restored: true` to the entry data. `markOpen: true` clears the mark.
- Call `this.startQueuedMessageWhenIdle(record)`.

The record shows "Waiting for your answer" while the card is pending, because projection already treats ids in `pendingHostUiRequests` as open.

`startQueuedMessageWhenIdle` returns at once while `record.restoredRequestIds.size > 0`. So nothing queued starts while a restored card is open.

### 4. The same card asked again takes the restored answer

In `createDialogPromise`, after `const question = questionOf(request)` and before the recorder, call `this.restoredAnswerFor(record, question)` when `question` is defined:

1. Read `sessionManager.getBranch()` in order. Map each asked half by request id.
2. Each outcome entry with `restored: true` and a `picked` outcome is a candidate, with its asked half's question.
3. Drop a candidate when an asked half after its outcome entry has the same question.
4. Return the newest remaining candidate whose question is the same as `question`.

"Same" is `isDeepStrictEqual(sameForm(a), sameForm(b))`, where `sameForm(q)` is `parseQuestionRecordQuestion(JSON.parse(JSON.stringify(q)))` without `askUser` and `decisionType`. Kind, title, options, message and tabs decide.

When a candidate is found: write the asked half (`markOpen: false`), then the outcome (`markOpen: false`), emit no host request, and resolve with `parseResponse({ requestId, value: option })` for a select, or `parseResponse({ requestId, confirmed: option === "Confirm" })` for a confirm. The new asked half has the same question, so the candidate is used up.

Why full content: the user approves exactly what they saw. If the specs changed, the design card differs and is shown again. Spike 2 shows the design approval card is the same across two `set_stage` calls on unchanged files.

### 5. The answer goes to the thread as a message, after the card closes

New module `apps/desktop/electron/conversation/restored-cards.ts`:

```ts
export function restoredAnswerText(title: string, option: string): string {
  const heading = splitQuestionTitle(title).heading;
  return [
    "The user answered a card that was still open when the app stopped.",
    `Card: ${JSON.stringify(heading)}`,
    `Answer: ${JSON.stringify(option)}`,
    "The app closed the card when it stopped. A tool result that says the user closed, declined or did not approve it is wrong.",
    "If an ask_user call of yours asked it, this is its answer: act on it and do not ask it again. If another tool call asked it, for example set_stage, call that tool again with the same input: the same card then takes this answer at once and is not shown again.",
  ].join("\n");
}
```

`ThreadMessageDetails` (`packages/session-driver/src/thread-message.ts`) gets `readonly restoredAnswer?: { readonly title: string; readonly option: string }`. Its reader keeps it when both are strings.

`app-store.ts` gets one method for every card answer:

```ts
private async respondToCard(sessionRef: SessionRef, response: HostUiResponse): Promise<void>
```

It looks up the dialog in `pendingDialogs`, removes it (`removePendingExtensionDialog`) and its timeout, then calls `driver.respondToHostUiRequest`. When the dialog has `restored` and the response has `value` or `confirmed`, it then calls `conversationOwner.deliverBackgroundInstruction(sessionRef, restoredAnswerText(dialog.title, option), { startedBy: "user", threadMessage: { id: randomUUID(), kind: "message", appSender: { kind: "pi-gui" }, restoredAnswer: { title: dialog.title, option } } })`. `option` is the value, or "Confirm" or "Cancel". Replace the three direct `this.driver.respondToHostUiRequest` calls in `app-store.ts` (`cancelPendingDialogsForSession`, `answerDialog`, `sendHostUiResponse`) with `respondToCard`. The composer, quick answers, the phone and `answer_subtask_question` all reach one of these.

In `deliverBackgroundInstruction` (`app-store-composer.ts`), a thread with an open restored dialog is `queueOnly`, like a paused tree. Add `hasRestoredCard(sessionRef): boolean` to the composer host: true when `pendingDialogs` holds a dialog with `restored`. The answer itself is not held, because its dialog is removed before it is delivered. A paused tree still queues the answer until Resume. The user's own message is not held by this: as for a live card, it closes the restored card without an answer and is then sent (review fix round 2).

### 6. Launch

In `initialize`, replace `takeOpenQuestions()` with `listOpenQuestions()` (same error handling, returning `[]`). Replace the `reportInterruptedChildRuns()` call and the `tellCutOffThreads(cutOff, cutOffLeads)` call with one call:

```ts
void this.restoreCardsAndTellCutOff(marks, cutOffLeads).catch(...log...);
```

```ts
private async restoreCardsAndTellCutOff(marks, leads): Promise<void> {
  const showing = new Set<string>();
  await Promise.all(marks.map(async ({ sessionRef, requestIds }) => {
    try {
      await this.ensureSessionReady(sessionRef);
      const restored = await this.driver.restoreQuestions(sessionRef, requestIds);
      if (restored.length === 0) return;
      showing.add(sessionKey(sessionRef));
      this.threadPauses.forget(sessionRef);
    } catch (error) { console.error("[app-store] showing a card again failed", error); }
  }));
  void this.orchestrationOwner.reportInterruptedChildRuns(showing).catch(...log...);
  await Promise.all(leads.map(async (sessionRef) => {
    const notice = cutOffNotice(true, showing.has(sessionKey(sessionRef)));
    if (!notice) return;
    // jk's delivery of the lead notice, unchanged: ensureSessionReady, then
    // deliverBackgroundInstruction(sessionRef, notice, { alwaysQueue: true, threadMessage: pi-gui }).
  }));
}
```

`conversation/cut-off-questions.ts`: delete `cutOffQuestions` and `cutOffQuestionsNotice`. Change `cutOffNotice` to:

```ts
export function cutOffNotice(leadWasRunning: boolean, showsCard: boolean): string | undefined {
  return leadWasRunning && !showsCard ? CUT_OFF_TURN_NOTICE : undefined;
}
```

Delete `tellCutOffThreads`. `CUT_OFF_TURN_NOTICE` is unchanged.

`reportInterruptedChildRuns(store, skip: ReadonlySet<string>)` (orchestration, and the `OrchestrationOwner` interface): leave out each child whose session key is in `skip`. Its `noticeDue` stays, with `runSeen` false after a restart (`toPersistedOrchestrationChildren`). So `checkChildNotice` sends the notice when the run started by the answer ends. A child whose card is closed without an answer starts no run, so its parent gets no notice until the child runs again. That is accepted: nothing ended.

`ThreadPauseOwner.forget(ref)`: delete the thread from its tree's listed threads and save the trees. The tree stays paused. So Resume does not continue it with a note, and its queued answer reaches it on Resume like any queued message of a paused tree.

### 7. A graceful quit needs no change

The dropped mid-step resume needed the catalog to keep `running` after a graceful quit. The kept parts do not: a restored card comes from its mark, and a mark survives a graceful close (see Context). `jk`'s cut-off lead continue reads `running` after a graceful quit, and its scenario "Quit while a lead and a Freeform thread are working" passed its gate on `jk`. So the earlier re-marking in `main.ts` is dropped. Spike 1 saw `idle` after an in-process `closeSession` with a local catalog; in the app the runtime writes through main, and `jk`'s passing quit scenario shows the status survives there. If that ever changes, it is `jk`'s feature that breaks, not this one.

### 8. Working threads for the quit prompt

New module `apps/desktop/electron/application/working-threads.ts`:

```ts
export function workingThreadRefs(
  workspaces: readonly { readonly id: string; readonly sessions: readonly { readonly id: string; readonly status: string }[] }[],
  dialogsOf: (key: string) => readonly unknown[],
): SessionRef[];
```

It returns, in order, each session with `status === "running"` whose `dialogsOf(sessionKey)` is empty. Any open dialog blocks a step, so any dialog counts.

`app-store.ts`: `workingThreadRefs()` calls it with `this.state.workspaces` and `pendingDialogs` from `extensionUiBySession`. `workingThreadCount()` replaces `runningThreadCount()` in `main.ts` (the prompt message and `before-quit`). `pauseForQuit` sets `quitWait` from `workingThreadRefs()` and calls `this.threadPauses.pauseAll(working)`. `quitWaitRemaining` is unchanged. The prompt texts stay.

`ThreadPauseOwner.pauseAll(threads?: readonly ThreadRef[])`: with `threads`, it pauses the top-level trees of those threads that are not paused yet, and no other tree. Without, it works as today (Pause all in the sidebar).

### 9. The epic workflow skips restored cards

`workflows/app-store-workflows.ts`: in `relayQuestions`, skip a dialog with `restored` (it was relayed before the quit). In `mirrorQuestions`, for a dialog with `restored` that is not in `mirrored`, compute its route as today and, when the route goes to the user, put it in `mirrored` with `route.entry` and write nothing. So `mirrorOutcome` still writes its outcome.

### 10. The lifecycle plugin acts on a restored merge answer

`plugins/lifecycle/extensions/lifecycle.ts`: add `pi.on("message_end", ...)`. It acts only when all hold:

- the thread is a lead (`assignment.kind === "role" && assignment.role === "lead"`) in an active place, at stage monitor;
- the message has `role` "custom", `customType` `THREAD_MESSAGE_TYPE`, `details.appSender.kind` "pi-gui" and `details.restoredAnswer`;
- the first line of `restoredAnswer.title` matches `/^PR #(\d+) is ready\. Merge it\?$/` (number N).

For "Merge and archive" or "Merge, keep open": run `gh pr view --json number,state,url,baseRefName` in the checkout root, as `join_merge_queue` does. When the state is OPEN and the number is N, and the state does not already record an approval for N by the user, call `joinMergeQueue(ctx, root, readState(root), { number: N, url, base }, { archive: option === "Merge and archive", origin: "card" })`. For "Not yet": remove `mergeApproval`. Nothing else.

## Spikes

1. **Graceful close and resume** (first round, in a throwaway copy). An in-process `closeSession` with a local catalog wrote `idle`. The mark of an open card survived. Result: marks survive a graceful close; the `running` status question is settled by `jk`'s passing quit scenario (Decision 7).
2. **Design card is the same on a second `set_stage`** (`designSummary` and `designTabs` over two `snapshotChange` copies of an archived change). Title, message and three tabs were deep-equal. Result: Decision 4 can match the approval card exactly.
3. **pi docs**: `message_end` fires for custom messages with the message. Result: Decision 10 can read `details.restoredAnswer`.
4. **Delta specs against `jk`**: the change folder was copied into a scratch copy of `jk`'s `openspec/` and `openspec validate --strict` passed there.

## Risks / Trade-offs

- [A Done card whose body differs on the second `set_stage` is shown again] -> The user answers once more. Safe.
- [A lead adds `answer_to_reply` when it asks an `ask_user` card again] -> The title differs and the card is shown. The message tells the agent not to ask an `ask_user` card again, so this should be rare.
- [A child whose restored card is dismissed never reports] -> Accepted: its run did not end; it reports when it next runs.

## Size

The change has 15 scenarios. 6 of them are `jk` scenarios copied unchanged into MODIFIED blocks (2 in `task-state`, 2 in `child-completion-notice`, 2 in `thread-pause`), because a MODIFIED block must hold every scenario. 9 are new or reworded, and 8 of those are unit or driver tests. Keep one change: the restored card is what the lead notice, the child notice, the pause rule and the workflow skip all key on, and removing `jk`'s re-ask without restoring cards in the same pull request would leave waiting threads with nothing.

## Review bar

The scenario checks prove:

- Driver: a card comes back from its record with the same id, content, `askUser` and `decisionType`; only questions no user message follows come back; marks stay across reopens until the card closes; an answer is recorded; the identical card asked again is answered once with no host request; a changed card and a dismissed card are not answered.
- Desktop, real Electron with a scripted model: after a kill, the card thread shows its card and record and gets no request; a quit with only that thread waiting shows no prompt; a second launch shows one card and still no request; the answer reaches the model as a message from the app; a message sent meanwhile arrives once after it; the tool asked again gets "approved" with no card. No check depends on a wall-clock wait: "no request" is checked after a barrier reply in another thread.
- Unit: the cut-off lead message is chosen only for a running lead that shows no card; a child that shows a card is left out of the launch report and reported once when its next run ends; working threads exclude any thread with an open dialog; Pause-all for given threads pauses only their trees; a forgotten thread is not continued on Resume; the workflow owner neither relays nor records a restored card and still answers and records its outcome; a restored merge answer joins the queue or removes the approval, and nothing else does.

Not verified (accepted risk): the wiring in `main.ts` of the working count into the prompt and `pauseForQuit` beyond the "no prompt" check; the launch wiring that feeds the restored set into the lead notice and the child report; a real lifecycle lead through a real `set_stage` (a project tool stands in); restored cards on the workflow board; desktop notifications.

## Review fix round 1

All five blocking findings were checked against the code at b8489da92 and accepted. The fix plan is in `tasks.md`, section "Review fix round 1".

- Findings 1 and 2 change Decisions 3 and 5. The driver makes the answer message in `closeRestored`, puts it first in the queue in the same step that records the outcome, and keeps the catalog mark until the message is in the session. `restoreQuestions` queues an answer again at a launch when the session does not hold it yet. The app no longer delivers the answer. This removes the race (a held message started by the released hold, or a paused queue with the answer appended last) and the loss (outcome saved, mark cleared, send failed).
- Finding 3: a message the app would send directly to an idle thread with a restored card is queued instead, so the driver's hold covers every path.
- Finding 4 changes Decision 1: `listOpenQuestions` removes marks of threads the catalog no longer has.
- Finding 5: the stale-draft fix from b8489da92 joins the contract as a `shared-client-core` requirement.

Accepted risk: a queued answer message cannot be removed from the queue by the user; it goes with the thread's next run.

## Review fix round 2

Plan in `tasks.md`, section "Review fix round 2".

- Finding 1 (a phone message closes a restored card) is refuted, and the contract now says it. A user's own message to a thread with an open card is a reply in a live session ("A typed reply answers a question", "Send with text alone is a reply"): it closes the card without an answer and reaches the thread. A card shown again behaves like a live card here. Only messages that are not the user's own (other threads, agents, schedules, the app) wait behind it.
- Finding 2 (card text queued before the answer) is accepted. The driver keeps every queued answer first, whatever order the app writes.
