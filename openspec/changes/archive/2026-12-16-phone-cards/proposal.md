## Why

pi-gui tasks stop on cards: `ask_user` questions, quick answers, design and plan approvals, amendment cards, merge cards and Done cards. Today only a desktop window can read and answer them, so work stalls until the user is back at the desk. Dogfooding from the phone (TASK-360.10) cannot start until the phone can answer every card. This is TASK-360.9, part of the iOS companion epic TASK-360.

TASK-417 (change `inline-question-content`) moves a question's content into the desktop transcript. The open question becomes a record in the transcript, and the card above the composer keeps only the answer controls. The user decided that the phone follows the same model, so the phone matches the desktop.

The user split the work in two. This change is the desktop and protocol half: everything the desktop sends to the phone and accepts from it. The phone core and the iOS app that draw and answer cards are TASK-360.26, which builds on this change.

## What Changes

**Added scope (decided by the user in the TASK-417 thread, confirmed on this approval card):** the desktop sends the phone question records in the transcript, not only a card. An open record has no outcome. An answered record has its outcome. In an epic workflow thread, the record carries the subtask label. The card the phone gets holds only what is needed to answer, like the desktop card.

- **Card for the phone.** For the open thread, the desktop sends the card the window draws: the oldest open question of `threadCards`. A workflow thread sends a lead's card with its subtask label. The card has its heading, its options, and its close action: Dismiss (a choice) or Cancel (a confirmation).
- **Question records for the phone.** The open thread's transcript gets question entries: the heading, the subtask label, the outcome (none while open) and the names of the record's sections. A section is a confirmation's tab, or else the question's context and message as one unnamed section.
- **Section text on request.** The phone asks for a section's text with a new `section_request` and gets `section_page` messages, in pages when the text is larger than one message. This reuses the transcript paging pattern. There is no general split-and-join layer.
- **Answers.** The phone sends `answer` (an option by index, typed text, or both) and `dismiss` commands. Main checks them and sends them through the same functions as a window answer, so they have exactly the same effect.
- **First answer wins.** When two answers to the same card arrive close together (phone and desktop, or two phone commands), the first one wins. A later one changes nothing. A phone answer that lost gets a `command_result` error that names the winner, for example "Answered on the desktop: SQLite". This also fixes a race on the desktop today: two answers to a card in a running thread both reach the model.
- **Closed cards.** Answering a card that is already closed changes nothing, and the phone gets the error "This card is already closed."
- **Needs-you mark.** It already follows the sidebar's waiting indicator. New checks prove that it appears with a card and goes away once the card is answered from the phone.
- **Protocol.** The envelope gets the card, question entries, section paging and the answer and dismiss actions. No version bump.

Not changing: text and editor prompts (they stay modals on the desktop and do not reach the phone), the desktop's own card and record UI, the protocol version. Not in this change: the phone core, the demo host and the iOS screens (TASK-360.26).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-remote-api`: the card and the question records reach the phone, sections are paged, the size limit covers them, and answer and dismiss commands are checked and take the window's path.
- `user-questions`: the first answer to a card wins, for window and phone answers.
- `remote-protocol`: the envelope gets the card, question entries, section paging and the answer and dismiss actions.

## Impact

- `crates/pi-remote-protocol`: `src/envelope.rs`, the generated TypeScript and Swift, `README.md`.
- `apps/desktop/electron/remote`: new `phone-questions.ts`; `phone-projection.ts`, `phone-view.ts`, `phone-commands.ts`.
- `apps/desktop/electron`: `ipc/request-validation.ts`, `conversation/app-store-composer.ts`, new `conversation/card-claims.ts`, `application/app-store.ts`, `main.ts` (wiring).
- Tests: desktop unit specs and a new core e2e spec with the Rust test phone.
- The phone core (`crates/pi-remote-core`) reads the new envelope through the crate. It must still build and pass its tests, but it does not use the new messages until TASK-360.26.
- Depends on TASK-417 (change `inline-question-content`): records keep tabs and the subtask, and the workflow thread holds its leads' records. This change merges after it.
