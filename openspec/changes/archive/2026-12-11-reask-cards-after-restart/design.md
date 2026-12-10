# Design

## Context

See proposal.md for why. What the code on `jk` does (after PR #63, merge commit `ec87d767`):

- Every `ctx.ui.confirm` and `ctx.ui.select` goes through `createDialogPromise` in `packages/pi-sdk-driver/src/session-supervisor.ts`. For a question card, `questionRecorder` calls `recordQuestion` twice: once when the card is asked (a `pi-gui.question` entry with `{ requestId, question }`) and once when it closes (an entry with `{ requestId, outcome }`).
- `recordQuestion` returns at once when `record.closed` is true. `closeSession` sets `record.closed = true` before `cancelPendingHostUiRequests`. So a card cut off by a closing session gets no outcome entry. `transcriptFromSession` then shows the record as `{ type: "closed" }` ("Not answered").
- A graceful app quit runs `before-quit` in `apps/desktop/electron/main.ts`: it flushes and calls `shutdownRuntimes`, which sends `shutdown` to each runtime process. `runtime-host.ts` then calls `closeAllSessions`, which calls `closeSession` for every session. Windows close only after that. When a window closes, `cancelPendingDialogsWithoutVisibleWindow` cancels only text prompts (`splitDialogsOnLeave` keeps questions), so it writes no outcome.
- Main is the only writer of the catalog (`catalogs.json` in the profile). A runtime writes through `createRemoteCatalogStorage`. `stoppedReplyId` is a precedent for state kept in a map apart from the session entries, with its own setter.
- At launch `initialize` in `apps/desktop/electron/application/app-store.ts` already lists the catalog sessions (to reset `running` to `idle`). At its end it calls `reportInterruptedChildRuns`, which sends a notice to threads after a restart. Its `sendChildNotice` clears its marker before it delivers, "so a crash between the two loses one notice instead of sending it twice".
- `deliverBackgroundInstruction(ref, text, { alwaysQueue: true })` is how main sends a thread a message of its own; the epic workflow uses it for briefs and notices. An idle thread starts a run for it.
- The epic workflow relays every new `ask_user` card of a lead to the workflow thread, and shows a lead's other cards in the workflow thread. A card asked again is a new card, so both keep working with no change (covered by the existing `epic-workflow` scenarios).

## Goals / Non-Goals

**Goals:**

- One rule for quit, kill and crash: a question record with no outcome when its session closed.
- Find those threads at launch without opening every session file.
- Each cut-off question gets at most one message, and pi-gui never answers a card itself.

**Non-Goals:**

- No new outcome type in the record. The record already reads "Not answered".
- No change to what a tool returns when its card closes, and no change to `closeSession`.
- No re-ask while the app runs, for example after a runtime process crash. The runtime-recovery rules stay as they are.
- No change to the epic board or the workflow relay.

## Decisions

### 1. The signal is the record's missing outcome, mirrored as a catalog mark

The driver marks a question as open in the catalog right after it appends the asked entry, and removes the mark right after it appends the outcome entry. Both happen in `recordQuestion`, after `manager.appendCustomEntry` and before the check `record.session?.sessionManager !== manager`, so a record written to a session manager that was replaced still clears its mark. A closed session writes neither the outcome nor the mark change, so the mark stays exactly when the record has no outcome. The mark write is fire-and-forget with a logged warning, like `setStoppedReplyId`.

The mark is an index, not a second copy of the question: it holds only the request id. The question's text comes from the record in the session file.

Alternatives considered:

- Scan every session file at launch for records with no outcome. Rejected: pi-gui has many threads (428 in the user's catalog) and the session files are large.
- Use the catalog `status` of `running`. Rejected: a graceful quit sets every session idle, and the merge and archive cards are asked after the run has settled.
- Track open cards in main's UI state. Rejected: it is saved with a delay, so a kill loses it.
- A new outcome "closed because pi-gui stopped". Rejected: a kill cannot write it, and the missing outcome already tells the cases apart.

### 2. Catalog storage

`CatalogFileState` gets `openQuestions: Record<string, { sessionRef: SessionRef; requestIds: string[] }>`, keyed by `sessionKey`. The session ref is stored because a workspace id can contain ":". Two new methods on `CatalogStorage.sessions`:

- `setQuestionOpen(sessionRef, requestId, open): Promise<void>` adds or removes one id. It removes the key when its list becomes empty, and it skips the write when nothing changed.
- `takeOpenQuestions(): Promise<{ sessionRef: SessionRef; requestIds: string[] }[]>` returns every mark and clears them in one write. It skips the write when there are none.

Only `setQuestionOpen` is forwarded from runtimes (`remote-catalog.ts`). Main calls `takeOpenQuestions` on its own store. A malformed `openQuestions` value in the file is read as empty: a lost mark loses at most one re-ask, and the catalog must still load. Session deletes and workspace syncs leave the map alone; a mark of a thread that no longer exists is dropped at the next launch.

### 3. At launch: take, pick, send

In `initialize`, right after the launch-time `markCatalogIdle`, main calls `takeOpenQuestions()`. If the take fails, main logs the error, sends no notices, and goes on with the rest of startup. A failed take must never stop the saved workspaces from loading. Taking clears the marks before anything is sent, as `sendChildNotice` does: a kill in between loses a message instead of sending it twice. Next to `reportInterruptedChildRuns`, main starts `reaskCutOffQuestions(marks)` without waiting for it. For each mark, in parallel and with errors logged per thread:

1. `await ensureSessionReady(ref)`, then read `transcriptFor(ref)`.
2. `cutOffQuestions(transcript, requestIds)` picks the `question` items whose `requestId` is marked and after which no `message` item with role `user` follows. A user message after the card means the thread moved on, for example after a runtime crash the user answered by typing.
3. When it picks at least one, `deliverBackgroundInstruction(ref, cutOffQuestionsNotice(picked), { alwaysQueue: true, stillWanted })`. `deliverBackgroundInstruction` waits for the thread again before it queues. The user can send a message during that wait. So `stillWanted` runs `cutOffQuestions` again on the latest transcript after that wait, with no further wait before the message is queued. When nothing is picked any more, nothing is sent.

There is no separate check for archived or deleted threads. Archiving closes a thread's open questions, which removes their marks. A thread archived some other way, or gone, is refused by `ensureSessionReady` or `deliverBackgroundInstruction` (`ARCHIVED_THREAD_ERROR`), and the error is logged.

`cutOffQuestions` and `cutOffQuestionsNotice` are pure functions in the new file `apps/desktop/electron/conversation/cut-off-questions.ts`.

### 4. The message

`cutOffQuestionsNotice` returns, for the questions "Which database?" (a choice) and "Approve design: Kept" (a confirmation):

```
pi-gui stopped while this thread waited for an answer, so it closed these questions (quoted as the cards showed them):
- "Which database?" (options: "Postgres", "SQLite")
- "Approve design: Kept"
The user did not answer them and did not close them. Nothing was approved or chosen. If a tool result said the user closed, declined or did not approve one of them, that result was wrong.
Ask each question again now. If a tool call of yours asked it, call that tool again: ask_user for a question, set_stage for an approval, so the gate runs again and the user sees a new card. If none of your tool calls asked it, end your turn.
```

Each question shows the first line of its title (`splitQuestionTitle(...).heading`). A choice adds its options. Every label is written as a JSON string. The labels are card data, not words of the user. Quoting keeps them visibly data, and a line break in an option becomes `\n` instead of a new line in the message.

This corrects the misleading tool result of a graceful quit ("The user closed the question ...", or "The user did not want ...") without changing any tool. After a kill there is no tool result at all; the provider sees the open tool call (spike 1).

"End your turn" covers the cards no tool call asked: the lifecycle's merge and archive cards are asked on `agent_settled`, so they come back when the turn ends. A setup offer asked before the first message has no saved record (PR #63 spike 2), so it is never marked in a saved session.

### 5. Approvals

A restart never approves. On a graceful quit the closing session answers the card `{ cancelled: true }`, so `confirm` returns `false`. On a kill the tool never returns. The message says nothing was approved and tells the agent to call `set_stage` again, which runs the gate and shows a new card. Only the user's click on that new card approves.

## Spikes

Run against pi-coding-agent from `origin/jk`, in `/tmp/reask-design/jk` (a `git archive` of `origin/jk` with `pnpm install`), outside the worktree. The spike script is `/tmp/reask-design/jk/packages/pi-sdk-driver/spike-reask.mts`. It uses the real `PiSdkDriver`, a scripted model and a project tool `wait_for_user` that asks `ctx.ui.select("Which database?", ["Postgres", "SQLite"], { signal })`.

1. A thread killed in a tool call accepts a new message. Phase one called the tool and waited on the card; the process was killed with `kill -9`. The session file then held `user`, `assistant` (stop reason `toolUse`, one tool call) and the asked `pi-gui.question` entry, with no tool result and no outcome. Phase two, a new process, opened the session: the transcript showed the record as `{ type: "closed" }` and the tool as `error`. Sending "pi-gui restarted; ask again" ran to `runCompleted`. The model got the context `system,user,assistant,user`. pi-ai's `transformMessages`, which every API provider runs, turned it into `system,user,assistant,toolResult("No result provided"),user`. The Claude bridge relies on Claude Code's own `repairToolPairing`, which stubs a missing tool result (its `convert.ts` says so). The runtime-recovery scenario "a runtime crash stops the family until its next use" already shows the same in the app: a tool dies with its process mid-turn and the next message gets a reply.
2. What a graceful close and a kill leave. Kill: the asked entry only, as in spike 1. Graceful (`closeAllSessions`, which is what a runtime does on `shutdown`): also the asked entry only, with no outcome entry, but a tool result "The user closed the question without picking an option." follows, and the scripted model was even called once more before the abort took effect. After reopen both read `{ type: "closed" }`. PR #63's test "a question left open when the session closes reads not answered" passes on `origin/jk` and checks the same with `closeSession`. Reading `main.ts`: `before-quit` shuts the runtimes down before any window closes, and a closing window cancels only text prompts. So a quit and a kill leave the same record, and decision 4 corrects the tool result that only a quit leaves.
3. Finding the threads at launch. `initialize` already lists the catalog at launch. The take reads the catalog file once more. The reviewer measured 0.15 ms median for an empty take on a 699 KB catalog. The user's real catalog is 699 KB with 428 threads. A catalog write (the same `mutateState` path as `setStoppedReplyId`) took 17.9 ms median and 24.4 ms at most over 20 writes (`/tmp/reask-design/catalog-cost.mjs`), mostly in file I/O. A question costs two such writes. Launch costs one more write, and only when marks exist.

## Risks / Trade-offs

- [A kill in the few milliseconds between a card's record and its mark, or between an outcome and the mark's removal.] -> The first loses one re-ask; the second can ask an answered question once more. Accepted: both need a kill at that exact moment.
- [A user message still waiting in the thread's queue is not in the transcript yet, so it does not stop the notice.] -> The notice is queued after it, so the user's message goes first. Accepted.
- [A kill between taking the marks at launch and sending the message.] -> The message is lost, as with `sendChildNotice`. Accepted: sending twice would be worse.
- [A worker's report or another thread's message that arrives after a card counts as a user message.] -> That card is not asked again. Accepted: the thread was already running on that message.
- [Every thread with marks starts its runtime process at launch.] -> Only threads that were waiting on a card, usually none or a few.
- [After a runtime crash while the app runs, the card is not asked again until the next launch.] -> Unchanged behaviour: the thread shows "pi stopped unexpectedly". At the next launch it is asked again unless the user wrote in the thread since.
