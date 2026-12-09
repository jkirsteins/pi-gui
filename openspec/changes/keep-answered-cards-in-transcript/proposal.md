# Proposal

## Why

A question card (a confirmation or a choice drawn above the message box) disappears from the thread once the user answers or closes it. Afterwards the user cannot see what was asked, its context, the options, or what they answered. For an `ask_user` question only a collapsed tool row with raw parameters is left, and for the merge, archive and setup cards nothing is left at all.

## What Changes

- Every question card a thread shows is kept as a record in the thread's transcript, at the point where it was asked. This covers every `confirm` and `select` from any extension: `ask_user`, the design and plan approval cards of `set_stage`, the merge card, the archive card, the lifecycle setup offer, `lifecycle_setup`, `backlog_init`, `switch_task_kind`, and any other extension's card.
- No card has its own code for this. One shared rule decides which requests are question cards, for both drawing and recording, and the runtime records every such request in the one place where a request waits for the user's answer. Tests check each part: one fails if a second such place appears or a card is not recorded, one fails if the app draws a card that the rule does not call a question, and one fails if a new request kind can be added without the typecheck asking for it to be classified.
- The record is stored in the thread's session file, so it survives an app restart and a transcript reload. It is not part of the model's context.
- The record is collapsed by default. It shows the question's first line and how the question ended:
  - the option the user picked (for a confirmation, "Confirm" or "Cancel"),
  - "Dismissed",
  - "Answered by typed reply",
  - "Closed because the run stopped",
  - "Closed without an answer" (for every other close: the extension closed it, it timed out, the thread was archived, the app quit).
- Expanded, the record shows the full context as formatted markdown, the confirmation's message or its tabs, and every option with the chosen one marked.
- The record is read-only. It has no buttons that answer.
- An agent that reads the thread with `read_thread` sees a closed record as one line: `[question] <first line> -> <outcome>`. An open question is left out.
- While a question card is open, its record is not drawn. It appears in its place once the card closes.
- The app tells the runtime why it closed a question: a click on Dismiss or Cancel, a typed reply, or Stop. Any other close counts as "closed without an answer".

Out of scope: what the cards ask, the answer text the model gets, and the look and behaviour of the live card. Text prompts (input and editor modals) are not question cards and get no record.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-questions`: adds requirements that a question card is recorded in the transcript with its outcome, that no card can skip its record, that the record is drawn collapsed and read-only, and that the app reports why it closed a question.

## Impact

- `packages/session-driver`: a new transcript item kind for a question record, the shared `questionOf` rule for what a question card is, and an optional close reason on a cancelled host UI response.
- `apps/desktop/contracts/question-dialogs.ts`: the card-or-modal decision uses `questionOf`.
- `packages/pi-sdk-driver`: the dialog path in `session-supervisor.ts` writes the record to the session as custom entries and emits it live; `session-supervisor-utils.ts` projects the entries into the transcript.
- `apps/desktop/electron`: the main process passes the close reason for a typed reply and for Stop, accepts the reason from the renderer, places the record in the live timeline, and gives it a text form for `read_thread`.
- `apps/desktop/src`: a new timeline item draws the record; the live card's Dismiss and Cancel send the "dismissed" reason.
- Session files grow by the size of each question asked. An approval card stores the proposal, specs and design text once more.
