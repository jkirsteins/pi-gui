# Design

## Context

See proposal.md for why. What the code does on the base branch `jk`:

- Every confirmation and choice goes through `createDialogPromise` in `packages/pi-sdk-driver/src/session-supervisor.ts`. For a question (`questionOf(request)`), `questionRecorder` writes a `pi-gui.question` custom entry right after the request is emitted, and an outcome entry when it closes. Each write also queues a live `transcriptItemAppended` event, and sets or clears the question's open mark in the catalog.
- So the record exists in the transcript from the moment of asking. While the question is open it has no outcome. `getTranscript` passes the session's pending request ids, so an open record keeps no outcome. A record with no outcome that is not pending reads `closed` ("Not answered").
- The record does not keep a confirmation's tabs. `parseQuestionRecordQuestion` in `session-supervisor-utils.ts` drops unknown fields.
- `buildDisplayTimelineItems` in `apps/desktop/src/features/conversation/timeline-turns.ts` hides a question item that has no outcome or whose request id is in `openQuestionIds`. `useTimelineRows` builds `openQuestionIds` from the selected thread's own `pendingDialogs`.
- `QuestionRecord` (`question-record.tsx`) draws a closed record: a toggle with heading and outcome, and when expanded, the context and message as markdown and the options.
- `QuestionCard` (`question-card.tsx`) draws the heading, the body (markdown, or `QuestionTabs` with folded or two-pane outlines), the options, and Dismiss or Cancel. Since the change `merge-question-card-into-composer` (archived on `jk` in 1a907a87), the card sits at the top of the message box, inside its border. It has no text field, no Send button and no reply hint: the message box's text field and send button answer it (`useOpenQuestion`, test id `send`).
- In a workflow thread, `threadCards` in `apps/desktop/contracts/workflow-cards.ts` adds each lead's open cards for the user, labelled with `subtask`. A lead thread gets no cards. The workflow owner in `apps/desktop/electron/workflows/app-store-workflows.ts` already scans leads' pending dialogs on every new dialog (`relayQuestions`) to send `ask_user` questions to the workflow agent.
- Main writes into a session through the runtime driver with methods such as `appendThreadNote` (`pi-sdk-driver.ts`, `process/protocol.ts` `SESSION_METHODS`, `apps/desktop/electron/runtime/runtime-driver.ts`). The supervisor opens a closed session on demand with `ensureRecord`.

## Goals / Non-Goals

**Goals:**

- The record is the transcript item for a question, open or closed. There is one way to draw a question's content.
- The card in the message box holds only its answer controls and a "Show in transcript" button. The message box keeps its text field and send button, which answer the card.
- Tabs are saved with the record and survive a restart.
- A lead's question for the user is recorded and drawn in the workflow thread, labelled with the subtask.

**Non-Goals:**

- No change to how a question is asked, answered, stopped, archived or asked again after a restart.
- No change to text and editor prompts, sidebar quick answers, the phone app, or `ask_user` questions sent to the workflow agent.
- No content fallback on the card. If a record is missing, the card still answers, but the content shows nowhere (see Known limits).
- No change to the ask guidance that says the card covers the thread.

## Assumptions checked

Spikes ran outside the worktree, in `/tmp/iqc-spike` and in a throwaway git worktree at the same commit, since removed.

1. **Tabs are small enough to save.** `designTabs` from `plugins/lifecycle/src/ask.ts`, run on all 161 archived changes, gives tab JSON of 31 KB median, 80 KB at the 90th percentile, and 208 KB at most (`/tmp/iqc-spike/tabsize.mts`). For comparison, 2000 recent session files have a median of 0.6 KB and a 90th percentile of 0.9 MB. An approval adds tens of KB to a file. Accepted.
2. **A record with tabs and a subtask round-trips and stays out of model context.** With pi's `SessionManager`, a `pi-gui.question` entry with an 80 KB tab, an outline with a text change and a `subtask` field, then an outcome entry, are read back equal after `SessionManager.open`. `buildSessionContext().messages` holds only the user message (`/tmp/iqc-spike/roundtrip.mjs`).
3. **The record of an open question already exists in the renderer.** Code reading: `recorder.asked()` queues the item with no outcome right after the request event, and `getTranscript` keeps the outcome empty for pending ids. So the timeline can draw the open record in place; today it only hides it.
4. **The main test hook can inject a record.** In the Electron app, `emitTestSessionEvents` with a `hostUiRequest` and two `transcriptItemAppended` question items (one with an outcome, one without) shows the card, and draws the closed record in the timeline (`/tmp/iqc-spike/zz-iqc-spike.spec.ts`, run inside the throwaway worktree, passed). So the e2e suites that inject a question through the hook can inject its record too, and keep testing the renderer path.
5. **Two panes still fit in the transcript.** In the same spike, a record is 766 px wide in a 1480x980 window, 730 px at 1000x600 and 602 px at 640x800. The record body has 14 px padding on each side, so the tab body is about 738 px at 1480 (two panes, threshold 640) and below 640 at a 640 px window (folded). Today a two-option card with a short context is 280 px tall at every size.
6. **Main can write into another session.** `appendThreadNote` shows the path: a supervisor method, its name in `SESSION_METHODS`, and a `RuntimeDriver` method that calls `forSession`. `ensureRecord` opens the target session if it is closed.
7. **The live path updates a record in place.** `transcriptItemAppended` in `app-store-timeline.ts` replaces an item with the same id when `isCardEntryItem` is true, which holds for `question`. Row equality (`sameRowContent` in `timeline-layout.ts`) compares a question's id and outcome, so a change of outcome redraws the row.

## Decisions

### 1. An open record is a record without an outcome

`buildDisplayTimelineItems` changes its question rule:

- a question item whose `requestId` is in `openQuestionIds` is kept, with its `outcome` removed;
- a question item with no outcome that is not in `openQuestionIds` is left out (the short gap between a card closing and its outcome arriving, as today);
- every other question item is kept as it is.

So in the display rows, "no outcome" means "open". No new prop reaches the row. Row equality already compares the outcome, so the row redraws when the question closes. Removing the outcome also covers a record that the projection marked `closed` while its question is still open elsewhere (decision 6).

`openQuestionIds` comes from the cards the thread's view draws, not from the thread's own dialogs: `questionRequestIds(threadCards(snapshot, ref).map((card) => card.dialog))`, computed in `App.tsx` and passed to `useTimelineRows` in place of `dialogs`. In a workflow thread this includes every lead's open question for the user. In a lead thread `threadCards` is empty, so the lead's own open record stays hidden, as today. Every open question of the thread is drawn open, also when the card shows an older one first.

### 2. `QuestionRecord` draws both states

`QuestionRecord({ item })` in `apps/desktop/src/features/conversation/question-record.tsx`:

- Both states: when `item.subtask` is set, a line `{taskId} {title}` with test id `question-record-subtask`, above the heading.
- Open (no outcome): an `article` with test id `question-record` and `data-open="true"`. A header that is not a button holds the heading (test id `question-record-heading`) and the label "Waiting for your answer" (test id `question-record-waiting`). Under it, the body (test id `question-record-body`) holds `<QuestionContent question={item.question} />`. No toggle, no option list.
- Closed: as today, the toggle with heading and outcome. Expanded, the body holds `<QuestionContent question={item.question} />` and then the option list.

The expanded state starts false, so a record that closes while on screen collapses.

### 3. `QuestionContent` is the one place that draws a question's content

New file `apps/desktop/src/features/conversation/question-content.tsx` exports `QuestionContent({ question }: { question: QuestionRecordQuestion })`:

- a confirmation with `tabs` draws `QuestionTabs`, moved here unchanged in behaviour from `question-card.tsx` (tab strip, arrow keys, Home and End, "Source diff", `FoldedOutline` and `OutlinePanes` through `useShowsPanes`);
- otherwise it draws `[context, message].filter(Boolean).join("\n\n")` with `MessageMarkdown`, or nothing when empty.

Styles: the `question-card__tab-row`, `question-card__tabs`, `question-card__tab`, `question-card__source-toggle` and `question-card__body` rules move to `question-content__*` names. The content has no height limit, so the transcript is the only scroll. A two-pane panel keeps a fixed height of `min(60vh, 560px)` with `overflow: hidden`, so each pane scrolls on its own, as today. The heading size rules (18px, 16px, 15px, 1em) move to `.question-record__body`. The image cap selector `.question-card .message__image img` becomes `.question-record .message__image img`.

### 4. The card holds only the answer controls

`QuestionCard` loses its body and `QuestionTabs`. It gains a prop `onShow?: () => void` and a ghost button "Show in transcript" (test id `question-card-show`) on the title row, at the right. `PendingQuestionCard` gains `onShow?: (card: ThreadCard) => void`. `App.tsx` passes `(card) => viewport.scrollToItem(\`question:${card.dialog.requestId}\`)`. `scrollToItem` already anchors the row's top at the top of the view and does nothing when the row is not in the layout. Everything else on the card stays: subtask label, heading, options, Dismiss or Cancel, pending and error feedback, and the height limit, so a long option list scrolls inside the card. The text field and the send button stay in the message box, as `jk` has them.

### 5. Records keep tabs and may name a subtask

In `packages/session-driver/src/transcript.ts`:

- the confirm variant of `QuestionRecordQuestion` gets `readonly tabs?: readonly HostUiTab[]`;
- `questionOf` returns `tabs` for a confirm request that has a non-empty `tabs` list;
- `SessionTranscriptQuestion` gets `readonly subtask?: QuestionRecordSubtask`, with `QuestionRecordSubtask = { readonly taskId: string; readonly title: string }`;
- new type `QuestionRecordWrite = { readonly requestId: string; readonly question: QuestionRecordQuestion; readonly subtask?: QuestionRecordSubtask } | { readonly requestId: string; readonly outcome: QuestionRecordOutcome }`.

The driver records through `questionOf`, so tabs reach the asked entry with no other change. In `session-supervisor-utils.ts`, `parseQuestionRecordQuestion` keeps `tabs` on a confirmation when `confirmTabs({ tabs: value.tabs })` (from `confirm-tabs.ts`) accepts them, and drops them otherwise. The projection reads `data.subtask` from the asked entry and keeps it only when `taskId` and `title` are non-empty strings. Records written before this change have no tabs and show the message.

### 6. `appendQuestionRecord` writes a record into another thread

New supervisor method `appendQuestionRecord(sessionRef: SessionRef, write: QuestionRecordWrite): Promise<void>`, exposed like `appendThreadNote`: on `PiSdkDriver`, in `SESSION_METHODS`, and on `RuntimeDriver` through `forSession`.

- It calls `ensureRecord(sessionRef)` and uses that session's manager.
- A question write appends `{ requestId, question, subtask? }` as a `pi-gui.question` entry and queues the live item with the entry's timestamp as `createdAt`.
- An outcome write finds the asked entry with the same `requestId` in `manager.getEntries()`. When there is none it returns. Otherwise it appends `{ requestId, outcome }` and queues the live item with the asked entry's question, subtask and timestamp.
- It never touches the catalog's open mark.

To share code, `recordQuestion` gets an options argument `{ subtask?: QuestionRecordSubtask; markOpen: boolean }`. `questionRecorder` passes `markOpen: true`; `appendQuestionRecord` passes `markOpen: false`. `recordQuestion` adds `subtask` to the entry and the live item when set.

In the workflow thread's own session the record's request id is never pending, so `getTranscript` marks an unanswered record `closed`. While the lead's question is open, decision 1 removes that outcome and draws it open. After a restart the record reads "Not answered", like the lead's own record.

### 7. The workflow owner mirrors lead questions

In `app-store-workflows.ts`:

- `WorkflowOwnerHost` gets `appendQuestionRecord(ref: SessionRef, write: QuestionRecordWrite): Promise<void>`. `app-store.ts` implements it with `this.driver.appendQuestionRecord`.
- A map `mirrored = new Map<string, SessionRef>()` from request id to workflow thread.
- `mirrorLeadQuestions()`: for each workflow (with `withStarting`) and each lead, for each pending dialog with `isQuestionDialog(dialog) && !isWorkflowQuestion(dialog)` whose id is not in `mirrored`: add it, then write `{ requestId: dialog.requestId, question: questionOf(dialog)!, subtask: { taskId: node.taskId, title: node.title } }` to the workflow thread. On a failed write, delete the id and log, as `relayQuestions` does.
- `mirrorLeadOutcome(requestId: string, outcome: QuestionRecordOutcome)`: when `mirrored` has the id, delete it and write `{ requestId, outcome }` to that workflow thread.
- All mirror writes go through one promise chain, in call order, so an outcome never overtakes its question.
- `mirrorLeadQuestions()` runs wherever `relayQuestions()` runs: in `tickOnce` and from `applyHostUiRequest` in `app-store.ts`.

In `app-store.ts` `handleSessionEvent`, after the event is applied: when `event.type === "transcriptItemAppended"`, `event.item.kind === "question"` and `event.item.outcome` is set, call `this.workflowOwner.mirrorLeadOutcome(event.item.requestId, event.item.outcome)` and log a failure.

The outcome comes from the lead's own record, so every way a question ends (an answer from the workflow thread, Stop, archive, the extension's abort, a timeout) reaches the workflow thread's record with the same outcome.

### 8. Tests that inject a question also inject its record

New helper `askWithRecord(harness, sessionRef, request)` in `apps/desktop/tests/helpers/question-cards.ts`. It calls `emitTestSessionEvents` with the `hostUiRequest` and a `transcriptItemAppended` item `{ kind: "question", id: "question:<requestId>", requestId, createdAt, question: questionOf(request) }`. The suites that read a question's content after injecting it use it. Nothing writes an outcome for an injected question, so those tests do not check the collapsed record; the real-driver tests do (`question-records.spec.ts`, `long-dialogs.spec.ts` approval, `epic-workflow.spec.ts`).

## Existing scenarios that change

- user-questions: "A question is a card, not a modal", "Long questions and prompts keep their buttons on screen", "A confirmation can show tabs", "A question card shows formatted markdown", "A question shows its context", "An outlined tab can show two panes", "A question is recorded in the thread" and "A record is drawn collapsed and read-only" are modified. The unchanged scenarios inside them are copied as they are, because a modified requirement replaces the whole block. Two copied scenarios now name their one test with `-g` instead of running the whole file.
- epic-workflow: "The workflow thread shows its leads' cards to the user" gains the record in the workflow thread and in the lead thread.
- inline-images and transcript-diagrams: the question card's context or tabs become the question's record.
- user-questions: "A text change shows as rendered rows with marked words" is modified only in wording: its rows wrap inside the question's record, not the card. Its scenario heading and test name keep the word "card", because OpenSpec refuses a renamed scenario inside a modified requirement.
- The modified user-questions requirements start from the text that `merge-question-card-into-composer` left on `jk`: the card is inside the message box, the message box's text field and send button answer it, and there is no reply hint. This change keeps all of that.
- Not changed, because their text does not place the content in the card: the outline, badge and spec layout setting requirements, and "A card and the message box share one border and one input". Their tests change only where they look for the tab (the record instead of the card).

## Review bar

The scenario checks prove:

- Where the content is: the card holds no context, message, tab or image, and the question's record holds them, open while the question waits and expanded after it closes, for plain choices, confirmations with a message and confirmations with tabs.
- The card's size and reach in a 1000x600 window: its controls and the message box stay inside the window, it is at most 240 px tall, the transcript scrolls to the end of a long message or tab, and "Show in transcript" brings the record's heading into view.
- Tab behaviour in the record: switching, arrow keys, folded and two-pane outlines, the narrow fallback, markdown and heading sizes, diagrams and images.
- Records keep tabs, in the driver across a reopen and in the app across a relaunch.
- `appendQuestionRecord` keeps the record and its subtask across a reopen, and marks nothing open.
- In the app, a lead's questions are drawn open in the workflow thread with the subtask label, the answers reach the leads, the workflow thread's records collapse to the right outcomes and keep their tabs, and the lead keeps its own record.

They leave out:

- The look: spacing, colours, the "Waiting for your answer" label's style, and where the "Show in transcript" button sits on the title row.
- Scroll behaviour when a tall question opens while the transcript follows the newest output, and the sticky "Expand all" bar inside the transcript.
- The mirrored record in the workflow thread after a relaunch. The driver test proves the record is saved and projected; the app relaunch path is the same as for any record.
- A mirrored record reading "Not answered" for one state push after its question closes, before the real outcome arrives (Known limits).
- Questions whose record write failed.

These are accepted risks.

## Size

The change has 33 scenarios. 17 of them are unchanged copies that OpenSpec needs inside a modified requirement. 16 are changed or new, most of them only in where they look for the content.

Keep it as one change. The content has to move in one step: the card loses its content in the same change that the record gains it. The workflow part cannot ship later on its own. Without it, a lead's question in the workflow thread would show only its heading on the card and its content nowhere, because the lead thread draws no card and the workflow thread would have no record. Splitting it out would need a temporary content fallback on the card, which the next slice would delete.

## Known limits

- If a question's record write fails, its content shows nowhere. The card still answers.
- A mirrored record that the workflow thread loaded from disk while its question was open reads "Not answered" for one state push after the question closes, until the outcome write arrives.
- After a restart with a lead's question open, the workflow thread keeps that record as "Not answered", and the re-asked question gets a new record, as in the lead thread.
- The ask guidance and the `ask_user` description still say the card covers the thread. That is now only partly true; changing the guidance is out of scope.

## Risks / Trade-offs

- [Session files grow by each approval's tabs, up to about 200 KB.] -> Accepted, see assumption 1.
- [A tall open record can push earlier messages far up.] -> The user asked for the transcript to scroll; "Show in transcript" finds the start again.
- [Many e2e suites change their locators.] -> The tasks list each suite, and the implementer runs every scenario's command.
