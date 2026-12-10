# Proposal

## Why

A question card (a confirmation or a choice drawn above the message box) disappears from the thread once the user answers or closes it. Afterwards the user cannot see what was asked, its context, the options, or what they answered. For an `ask_user` question only a collapsed tool row with raw parameters is left, and for the merge, archive and setup cards nothing is left at all.

## What Changes

- Every question card a thread shows is kept as a record in the thread's transcript, at the point where it was asked. This covers every `confirm` and `select` from any extension: `ask_user`, the design and plan approval cards of `set_stage`, the merge card, the archive card, the lifecycle setup offer, `lifecycle_setup`, `backlog_init`, `switch_task_kind`, and any other extension's card.
- No card has its own code for this. The runtime records every confirmation and choice in the shared code that shows a host dialog and waits for its answer. Text prompts (input and editor modals) are not question cards and get no record.
- The record is stored in the thread's session file, so it survives an app restart and a transcript reload. It is not part of the model's context.
- The record keeps the question's title, and its options or its message. A confirmation's tabs are not kept: an approval card's record keeps its message, which is the summary with every scenario and its check. The live approval card still shows its tabs.
- The record is collapsed by default. It shows the question's first line and how the question ended: the option the user picked (for a confirmation, "Confirm" or "Cancel"), or "Not answered" for every other close.
- Expanded, the record shows the rest of the title and the message as formatted markdown, and every option with the chosen one marked.
- The record is read-only. It has no buttons that answer. While a question card is open, its record is not drawn. It appears in its place once the card closes.

Out of scope: what the cards ask, the answer text the model gets, the look of the live card, and why a card closed without an answer (Dismiss, typed reply, Stop and the rest all read "Not answered"). `read_thread` does not show question records.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-questions`: adds requirements that a question card is recorded in the transcript with its outcome, that every question card is recorded and nothing else, and that the record is drawn collapsed and read-only.

## Impact

- `packages/session-driver`: a new transcript item kind for a question record, and the shared `questionOf` rule for what a question card is.
- `packages/pi-sdk-driver`: the dialog path in `session-supervisor.ts` writes the record to the session as custom entries and emits it live; `session-supervisor-utils.ts` projects the entries into the transcript.
- `apps/desktop/contracts/question-dialogs.ts`: the card-or-modal decision calls `questionOf` instead of keeping its own list of kinds, with no change in behaviour (the existing scenario "Which prompts are questions" covers it), and the outcome label lives here.
- `apps/desktop/src`: a new timeline item draws the record. The live confirmation card's Cancel button answers "no" instead of closing the card without an answer, so the record can say "Cancel". The extension's `confirm` call still returns `false` for Cancel.
- Session files grow by the size of each question asked.
