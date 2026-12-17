## Context

A question card is drawn by `QuestionCard` in `apps/desktop/src/features/extensions/question-card.tsx`. An option click calls `onRespond({ requestId, value })`, and the Confirm button calls `onRespond({ requestId, confirmed: true })`. `onRespond` is `appActions.respondToDialog` (`apps/desktop/src/app/use-app-actions.ts:88`), which calls the IPC `respondToHostUiRequest`. Main removes the pending dialog and calls `driver.respondToHostUiRequest` (`apps/desktop/electron/application/app-store.ts:4314`). In the runtime, `SessionSupervisor.respondToHostUiRequest` resolves the pending request (`packages/pi-sdk-driver/src/session-supervisor.ts:890`). `createExtensionUiContext` turns the response into the value that `ctx.ui.select` (a string or undefined) or `ctx.ui.confirm` (a boolean) returns (`session-supervisor.ts:2771-2870`).

A reply typed in the message box while a question is open goes through `composerDelivery` (`apps/desktop/contracts/question-dialogs.ts`) and `queueForRunningTurn` (`apps/desktop/electron/conversation/app-store-composer.ts:681-745`). It is queued as a steer, and then the open questions are closed.

The lifecycle plugin (`plugins/lifecycle/extensions/lifecycle.ts`) draws the merge card in `offerMerge` (~455) without awaiting it. It draws the archive card on `agent_settled` (~818, rule in `src/archive-offer.ts`). `setStage` (~1534-1830) moves to done with no card. Approval cards (design, plan, amendment) are awaited `ctx.ui.confirm` calls inside tools.

## Goals / Non-Goals

Goals:

- One card behavior for every question card above a thread's message box: tick, untick, text, Send.
- Typed text reaches the thread that asked, with the answer.
- Done needs the user's approval, with at most one card per task end.

Non-goals:

- Real multi-select. The user chose single select with checkbox marks.
- TASK-366 (rescue hatch, forced end). Nothing here blocks it: it can add its own Done path through the same Done card.
- New card kinds beyond the Done and change-ending cards.
- The new-thread prompt-refine card. It is drawn above the new-thread composer and has its own spec (`new-thread-prompt-refine`). It keeps today's behavior.
- Showing the typed text inside the question record in the timeline.

## Assumptions checked

Each was checked by reading the code named. No runtime spike was needed, because each answer is in one code path.

1. A card answer reaches the extension only as the return value of `select` or `confirm`. Their types are pi's: `string | undefined` and `boolean`. So the text cannot come back through the return value. Checked in `session-supervisor.ts:2771-2870`.
2. pi passes the dialog options object to the host unchanged, in the same process. The supervisor already reads `quickAnswer`, `askUser` and `tabs` from it, and `signal` is a live `AbortSignal` object. So a function in the options (`onNote`) reaches the supervisor and can be called there. Checked in `session-supervisor.ts:2835-2846` and `plugins/lifecycle/extensions/lifecycle.ts` (`tabs` and `quickAnswer` options).
3. `driver.replaceQueuedMessages` returns only after the queue step has handed the messages to pi (`changeQueue` then `queueWithPi`, `session-supervisor.ts:1702-1790`). So "queue the text as a steer, then answer the card" puts the text in pi's steering queue before the waiting tool continues. The existing typed reply relies on this order.
4. pi's agent loop reads the steering queue before the first model call and after each round of tool calls (`node_modules/@earendil-works/pi-agent-core/dist/agent-loop.js:90,116,191`). So a steer queued before the card resolves is in the same model request as the tool's result.
5. In an idle thread, the extension's own reaction to the answer starts the run: the merge card calls `pi.sendMessage(..., { triggerTurn: true })`, and `_startRun` marks the session as streaming at once (`pi-coding-agent/dist/core/agent-session.js:1509-1511, 1998-2011`). Text that main sends after the answer would race with that run, and `agent_start` aborts the merge card (`lifecycle.ts:543`). So the merge card takes the note itself (decisions 3 and 5). This is the only card in scope that is not awaited.
6. The sidebar quick answer calls `api.respondToHostUiRequest` with `{ value }` directly (`apps/desktop/src/features/threads/sidebar.tsx:420`). `quickAnswerDialog` accepts exactly two options (`question-dialogs.ts:40`). With three options the merge card would lose its quick answer, so the rule is widened to two or three.
7. Open cards are not restored after a restart. A question cut off by a quit or crash is asked again by the agent (TASK-280; `apps/desktop/electron/conversation/cut-off-questions.ts`). A response for a request id the supervisor no longer holds is ignored (`session-supervisor.ts:892-895`). So the tick and the text can live in the card component only, and nothing needs saving.
8. The workflow agent's `answer_subtask_question` answers only `select` cards marked `askUser` (`apps/desktop/contracts/workflow-cards.ts:21`). A Done card is not marked, so only the user answers it. Workflow lead cards show in the workflow thread and are answered there for the lead (epic-workflow).
9. `pi-gui:archive-task` makes main archive the thread like the sidebar's Archive (`orchestration-runtime.ts:507`, `main.ts:242`). That stops a run main still sees as running (`app-store.ts:1702`). At `agent_settled` pi has already marked the run finished before extension handlers run (`agent-session.js:755-762`). A stop then only closes questions (none) and aborts an idle session (`app-store-composer.ts:895-917`). Entering done already archives the lead's workers (task-stages, "Entering done stands the task down").
10. `gh pr view --json state,number` gives the number of the branch's pull request with its state. The merged gate today asks only for `state` (`plugins/lifecycle/src/gates.ts:300`).

## Decisions

### 1. The card (renderer)

Rewrite `QuestionCard` in `question-card.tsx`:

- State: `ticked: string | undefined` and `text: string`, both in the component. `PendingQuestionCard` keys the card by request id, as today, so a new card starts empty.
- Options: one `<button type="button" role="checkbox" aria-checked={ticked === option}>` per option, class `question-card__option`, with a mark span before the label. A select's options are `dialog.options`. A confirmation's only option is `"Confirm"`. A click sets `ticked` to the option, or to `undefined` when it is already ticked. A native button turns Space and Enter into a click.
- Text field: `<textarea aria-label="Add more context" placeholder="Add more context, if you want..." rows={1}>`. Enter without Shift, and not while composing (`event.nativeEvent.isComposing`), sends. Shift+Enter adds a line.
- Send: `<button className="button button--primary" data-testid="question-card-send">Send</button>`. It is disabled while busy, or while `ticked` is undefined and `text.trim()` is empty.
- Send calls a new prop `onSend({ option: ticked, text: text.trim() || undefined })`.
- Remove the Confirm button (`data-testid="extension-dialog-confirm"`). Keep Cancel (confirm) and Dismiss (select) with `data-testid="extension-dialog-cancel"`. They still call `onRespond`. Keep the hint "or type a reply below".
- `PendingQuestionCard` gets `onSend(card, answer)` from `App.tsx`, which calls a new `appActions.answerCard`. It uses the same action key (`hostUiResponseKey`) so the busy state and errors show as today.
- Move the prompt-refine rendering out: `new-thread-view.tsx` gets its own small `RefineQuestionCard` in `apps/desktop/src/features/threads/`, with today's option buttons, the "Your answer" field and "Use answer" (the code of today's select branch and `TypedAnswerForm`). `QuestionCard` then has one behavior and drops `onAnswerText`.
- Styles in the card's existing stylesheet: rows stack, the mark shows ticked and unticked states, and the field and Send sit under the options. No new tokens.

### 2. Routing a sent card (main and IPC)

Add the IPC call `answerQuestionCard(workspaceId, sessionId, answer)` with `answer: { requestId: string; option?: string; text?: string }`, in `contracts/ipc.ts`, `preload.ts` and `register-desktop-ipc.ts`. `request-validation.ts` gets `expectCardAnswer`: a non-empty `requestId`, an optional non-empty `option`, an optional `text` that is trimmed, and at least one of `option` and `text`.

Add `answerQuestionCard(sessionRef, answer)` to the conversation owner in `app-store-composer.ts` (exposed through `AppStore` like `respondToHostUiRequest`). It reads the pending dialog by request id; when there is none it only refreshes state. The answer response is `{ requestId, value: option }` for a select and `{ requestId, confirmed: true }` for a confirmation. Then:

| Ticked | Text | Card takes a note | Thread  | Steps                                                                                          |
| ------ | ---- | ----------------- | ------- | ---------------------------------------------------------------------------------------------- |
| yes    | no   | any               | any     | answer                                                                                         |
| yes    | yes  | yes               | any     | answer with `note: text`                                                                       |
| yes    | yes  | no                | running | queue `text` as the user's steer, then answer                                                  |
| yes    | yes  | no                | idle    | answer, then send `text` as the user's message                                                 |
| no     | yes  | any               | running | queue `text` as the user's steer, then close the thread's open questions (today's typed reply) |
| no     | yes  | any               | idle    | close this card (`cancelled: true`), then send `text` as the user's message                    |

"Queue as the user's steer" and "send as the user's message" reuse the steps of `queueForRunningTurn` and of the idle send in `sendComposerMessage`, with `userSubmit: true`. They SHALL NOT read or clear the composer draft or attachments of the thread. Extract one helper, `deliverCardText(store, sessionRef, text, { closesQuestions })`, used by the four text rows, so the composer path keeps its behavior. Answering uses the existing `respondToHostUiRequest` steps (remove the pending dialog, clear its timeout, call the driver).

The text always goes to the card's owner thread (`card.owner`), which for a workflow lead's card shown in the workflow thread is the lead.

### 3. A note for the extension (driver)

- `packages/session-driver/src/types.ts`: the `value` and `confirmed` variants of `HostUiResponse` get `readonly note?: string`. The `select` variant of `HostUiRequest` gets `readonly takesNote?: boolean`. The desktop's pending dialog record carries `takesNote` like `quickAnswer`.
- `session-supervisor.ts`, `select`: read `onNote` from the options. When it is a function, add `takesNote: true` to the request. In `parseResponse`, when the response has `value` and a non-empty `note`, call `onNote(note)` inside a try/catch that logs, then return the value. `parseResponse` runs right before the promise resolves, so the note is there before `select` returns.
- `expectHostUiResponse` accepts an optional string `note`.
- The question record keeps recording the option only.

### 4. Quick answers

`quickAnswerDialog` accepts a marked lone select with two or three options. The sidebar group wraps its buttons inside the sidebar's box. Sidebar buttons answer with the option alone, as today.

### 5. Merge card (plugin)

- Options: `"Merge and archive"`, `"Merge, keep open"`, `"Not yet"`. Options object: `{ signal, quickAnswer: true, onNote: (value) => { note = value } }`, with `note` a local of `offerMerge`.
- A Merge option: read the state again, write it with `mergeApproval: { pr: number, archive: choice === "Merge and archive" }`, then send the `merge-approved` message as today, with `\n\nThe user added: <note>` at the end when there is a note.
- "Not yet": when the state has `mergeApproval`, write it without. When there is a note, send `{ customType: "merge-not-yet", content: 'The user chose "Not yet" on the merge card for PR #<number> and wrote: <note>', display: true }` with `triggerTurn: true`.
- The epic workflow's automatic merge writes `mergeApproval: { pr: number, archive: false }` in the same `writeState` call that sets `autoMergeSent`.

### 6. Task state and the merged gate

- `plugins/lifecycle/src/state.ts`: add `mergeApproval?: { pr: number; archive: boolean }`, read only when `pr` is a positive integer and `archive` is a boolean. Remove `archiveOffer` from `TaskState` and from `readState`; old files keep the key and it is ignored.
- `plugins/lifecycle/src/gates.ts`: `merged()` asks `gh pr view --json state,number` and returns `GateResult & { number?: number }`.

### 7. Done in `setStage`

After the gates of the step pass (the closable gate for an outcome, the merged gate otherwise) and before the final state check, when `target === "done"`:

1. `ending` is `next.outcome ?? "merged"`. `before` is `current.outcome ?? "merged"` when `current.stage === "done"`, else undefined.
2. When `before === ending`, apply with no card (an update of the summary or reason).
3. Else, when `ending === "merged"`, `before === undefined`, and `current.mergeApproval?.pr` equals the merged gate's `number`, apply with no card. `archive` is `mergeApproval.archive`.
4. Else show the card with `ctx.ui.select(questionTitle(heading, body), options, { signal })` and wait:
   - heading: `PR #<number> merged. Mark <task> done?` (merged), `End <task> as completed?`, `Close <task>?`, or `Change how <task> ended?` when `before` is set.
   - body: merged: `cardBody(pushedPrs, next.summary, number)`. Completed or closed: the reason, a blank line, the summary. Change: `From <before> to <ending>.`, then the reason when given.
   - options: change: `["Change ending"]`. Workflow lead: `["Mark done"]`. Else `["Done and archive", "Done, keep open"]`.
   - No answer: return `The user did not approve moving the task to done. Stage stays <stage>. Nothing was written. If a reply from them follows as a message, act on it. Otherwise end your turn and wait for them.` (prefixed by the gate report).
   - `archive` is `answer === "Done and archive"`.
5. A workflow lead never archives: `archive` is false when `workflowLead()`.
6. `delete next.mergeApproval`. The existing state check, write, backlog update and task-done signal follow unchanged. After a successful write, when `archive` is true, set the plugin variable `archiveAfterRun = true`, and add "The user approved Done." to the report (or "Done was approved on the merge card." for step 3).

On `agent_settled`: when `archiveAfterRun` is true, set it to false, and when the run was not stopped, emit `pi-gui:archive-task` with the session id. This replaces the archive card handler.

A thread without a UI gets `undefined` from `select`, so it reads as "not approved" with no extra code.

### 8. Archive card removal

Delete `plugins/lifecycle/src/archive-offer.ts`, its `agent_settled` handler and `archiveCardOpen` in `lifecycle.ts`, and `plugins/lifecycle/test/archive-offer.test.ts`. A task already at done gets no card; the user archives it from the sidebar.

### 9. Prompts and tool text

- `plugins/lifecycle/prompts/lead.md`, Merge: the merge card has "Merge and archive", "Merge, keep open" and "Not yet"; a Merge choice also approves Done for that pull request. The summary bullet says "merge and Done cards".
- Ending without merging: replace "Move to done without asking: no card is shown, and the app's archive card is the only question the user gets." with: call `set_stage` with `stage: "done"` without asking in prose. The call is only a proposal: `set_stage` shows the user the Done card, or applies at once when the user already approved it with a Merge option on the merge card. Never treat the task as done before `set_stage` says so. If the user does not approve, act on their reply.
- Done: replace "The app offers to archive the task when your turn ends." with: the user chooses on the merge card or the Done card ("Done and archive" or "Done, keep open"), and the app archives the task when your turn ends. Do not ask the user about archiving.
- `set_stage` description: add "Moving to done asks the user on a Done card, unless the user already approved it with a Merge option on the merge card." The `summary` description names the merge card (stage "monitor") and the Done card (stage "done").
- `ask_user` description: "one button per option; they can also type their own reply instead" becomes "one row per option; the user can tick one and add text, or answer with text alone".
- No text uses the word "confirm" for the Done card.

## Existing scenarios that change

- user-questions: the long-dialog, tabs and re-ask scenarios now tick and send; re-ask also checks that an unsent tick and text are not kept.
- epic-workflow: "A lead's cards are answered in the workflow thread" ticks and sends.
- sidebar-quick-answers: the rule allows three options; the merge scenarios use the new labels; "archive task from the sidebar archives the lead" is deleted; the press-on-a-replaced-card scenario is folded into "The sidebar quick answer follows the replacement card", which runs the same test.
- task-stages: merge card options, the note, and the recorded approval; endings and switches go through the card.
- task-archive: the archive card requirements are removed; "Archive task" now uses "Done and archive".
- task-recap: the archive card scenario is removed.
- role-instructions: the Done and ending prompt checks.
- desktop-notifications: the scenario "A finished task notifies once through its archive offer" is removed. The requirement is removed and added again under a new name that names the Done cards, because OpenSpec refuses a modified requirement that drops a scenario. Its other four scenarios are copied unchanged. The Done card is a lead dialog, so "A lead question notifies once" covers its notification with no code change.

Other tests change only in how they answer cards, with no scenario text change:

- Every e2e test that clicks `extension-dialog-confirm` or an option button of a question card, for example in `question-cards.spec.ts`, `question-records.spec.ts`, `long-dialogs.spec.ts`, `reask-after-restart.spec.ts`, `epic-workflow.spec.ts`, `notifications.spec.ts`, `approval-spec-layout.spec.ts` and `merge-card.spec.ts`. They use one new helper, `answerCard(window, option, text?)`, in `apps/desktop/tests/helpers/question-cards.ts`.
- Every plugin test that calls `set_stage` with `stage: "done"`, for example `lifecycle-close.test.ts`, `lifecycle-backlog-close.test.ts`, `task-done.test.ts` and `lifecycle-tools.test.ts`. Their fake UI answers the Done card.
- `task-done-stand-down.spec.ts`: the test answers the Done card with "Done, keep open".

## Review bar

The scenario checks prove:

- The card's tick and untick rules and their `aria-checked` state, that a tick never answers, the Send button's disabled state, and keyboard use (Tab, Space, Enter).
- Routing in a running thread: option with text, and text alone, for an `ask_user` card and for a confirmation, each reaching the model in the expected request.
- The `onNote` contract in the driver, and the merge card's note and text-alone paths in the app.
- The Done rules in the plugin: the card, its titles, bodies and options, no approval on close, the recorded merge approval and its pull request number, the workflow lead's approval and "Mark done", the change-ending card, and when the archive request is sent.
- "Done and archive" ending with the lead and its worker archived in the app.
- The prompt phrases.

They leave out:

- The look of the card: the mark's drawing, spacing and the sidebar layout with three buttons, beyond the buttons being inside the sidebar's box.
- The idle-thread path "option with text on a card that takes no note". No card in scope uses it; it follows decision 2.
- The lifecycle's own design, plan and amendment approvals in the app. The e2e tests use a project tool's confirmation, which goes through the same card and routing; the plugin's approvals call the same `ctx.ui.confirm`.
- Whether the lead model acts on the new prompt text.

These are accepted risks.

## Size

The change has 36 scenarios. 7 are copied unchanged, because OpenSpec needs every scenario of a modified requirement. About 10 are new and about 19 change wording, mostly "click" becoming "tick and send".

Keep one change, because:

- The Done cards are built for the new card behavior: "a typed reply means not approved, and the lead gets the text" needs Part 1's text field and routing.
- The merge card is changed by both parts (the note and the new options). One change edits its plugin code, its tests and its scenarios once.
- Each part alone leaves a gap the user asked to close. Part 1 alone keeps two cards per task end. Part 2 alone has Done cards with no way to add context.

The alternative is two slices, filed as backlog subtasks of TASK-342:

1. Cards toggle and send (Part 1): every card ticks, unticks and sends option, text or both; the merge card takes a note with its current options. Usable alone.
2. Approved Done (Part 2): the merge card's three options and recorded approval, the Done and change-ending cards, the archive card removal and the prompt. Usable alone, with the cards' old one-click behavior until slice 1 lands.

The user decides.

## Risks / Trade-offs

- [Two paths for typed text: a note to the extension, or a user message] -> The note path is opt-in and used only by the merge card, which is not awaited (assumption 5). Every other card uses the message path, which the user sees in the thread.
- [The archive request at the end of the lead's run can meet a "running" status in main] -> The stop on a finished run is harmless (assumption 9). The e2e "Archive task" checks the end state.
- [The merge card loses its sidebar quick answer if the rule were left at two options] -> The rule allows three (decision 4).
- [A recorded merge approval outlives a failed merge] -> It is tied to the pull request number and needs `gh` to report that pull request merged. "Not yet" removes it.

## Review fix round 1

The fix plans are in `tasks.md`, section "Review fix round 1". No scenario text and no `Verified by` command changed, so the contract is unchanged. Every new test is a regression test.

| Finding                                                                         | Verdict                       | Reason                                                                                                                                  |
| ------------------------------------------------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Done uses a merge approval revoked while its gate runs                       | Accepted, rule 1              | The reviewer's test fails. The final state check in `setStage` does not compare `mergeApproval`.                                        |
| 2. A recap can undo an ending changed meanwhile                                 | Accepted, rule 1              | The reviewer's test fails. The final check does not compare `outcome`.                                                                  |
| 3. Idle card text can run a shell or extension command                          | Accepted, rule 2 (not rule 4) | The driver parses the text as a command, so a text-alone reply is lost. The text is the user's own, so this is not a security issue.    |
| 4. The running path answers the card when its text did not reach the turn       | Accepted, rule 2              | A refused queue write becomes an error state and the answer is still sent. A card steer behind a queued shell command waits in the app. |
| 5. A long choice with a long note pushes Dismiss and the message box off screen | Accepted, rule 1              | Reproduced in Electron: the card is 780 px in a 600 px window, and `.composer textarea` outranks the note's 120 px limit.               |
| 6. The option is trimmed in validation                                          | Accepted, rule 2              | "A " becomes "A": a wrong answer, or a refused valid option.                                                                            |
| 7. Duplicate labels show two ticked rows                                        | Refuted (NOTE)                | `select` returns only the label, so both rows give the same answer. No material consequence.                                            |

Card text is now "literal" (RF1.3, RF1.4): a new `literal` flag on `SessionMessageInput` and `SessionQueuedMessage`. Such text is never a shell command, an extension command or a prompt template. It is queued before any queued shell command. A delivery that fails leaves the card open with its tick and text.

## Review fix round 2

The fix plans are in `tasks.md`, section "Review fix round 2". No scenario text and no `Verified by` command changed, so the contract is unchanged. Every new test is a regression test.

| Finding                                                                | Verdict          | Reason                                                                                                                                                                                                                           |
| ---------------------------------------------------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. A literal card reply queued just after the run went idle is dropped | Accepted, rule 1 | The reviewer's driver test fails, and passes for an ordinary message. pi got no copy, so the delivery count treats it as delivered. Fix: the driver records literal messages pi was never given and keeps them until they start. |
| 2. Card text arrives one request after an earlier steer                | Accepted, rule 1 | The reviewer's Electron test fails. pi delivers steers one at a time in queue order. Fix: card text goes to the front of the queue. This also replaces the round 1 insertion before shell commands, so it is less code.          |

One delivery path for both was considered: handing the text to the driver with the answer and letting it steer or start a turn. It would bypass main's turn gate, queue list and transcript rows, so it is a larger change than these two fixes.
