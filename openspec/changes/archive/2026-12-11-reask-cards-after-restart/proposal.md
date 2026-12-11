# Proposal

## Why

A question card waits inside a tool call in the thread's runtime process. When pi-gui quits, is killed or crashes, the card is gone. After the next launch nothing asks the question again, so the thread waits forever unless the user notices it and types something. On a graceful quit the agent is even told "The user closed the question", which is not true.

This stalled the TASK-281 epic workflow: an app restart closed the cards of three task leads (two `ask_user` questions and one `set_stage` design approval). The workflow board kept all three as Running, and none of the 24 waiting subtasks could start until a person sent each lead a message by hand. This change automates that message. It is backlog task TASK-280.

## What Changes

- When a question card is asked, its record is already written to the session file (from "Keep answered cards in transcript"). Now pi-gui also marks the question as open in the catalog. The mark is removed when the record gets its outcome, whatever closed the question: an option, Confirm, Cancel, Dismiss, a typed reply, Stop, archiving, the extension or a timeout.
- A question that is still open when its session closes gets no outcome and keeps its mark. This holds for a graceful quit, a kill and a crash alike, because nothing is written at quit.
- When pi-gui launches, it takes all marks from the catalog once. For each thread with marks, it sends the thread one message. The message names each cut-off question, says the user did not answer or close it, says that nothing was approved, and tells the agent to ask again by calling the tool that asked it again (`set_stage` again for an approval, so the gate runs again).
- A question is not asked again when a user message came after it in the thread: the thread has moved on.
- pi-gui answers no card itself. A new card is the only way to approve anything.

Out of scope: a "Stalled" state on the epic board, what "resume" does in the epic thread, nudging stalled leads (TASK-85), text prompts (input and editor modals), and re-asking while the app keeps running after a runtime process crash. The text a tool returns when a card closes stays as it is; the message corrects it.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-questions`: adds a requirement that a question cut off by pi-gui stopping is asked again after the next launch, once, and a requirement that only questions left open when their session closes stay marked as open.

## Impact

- `packages/catalogs`: a new `openQuestions` map in the catalog file, with `setQuestionOpen` and `takeOpenQuestions`.
- `packages/pi-sdk-driver`: `recordQuestion` in `session-supervisor.ts` sets and clears the mark; `process/remote-catalog.ts` forwards `setQuestionOpen` to main.
- `apps/desktop/electron`: at launch the app store takes the marks and sends the message; a new module `conversation/cut-off-questions.ts` picks the questions and writes the message.
- Each question card adds two catalog writes in main (about 18 ms each, off the main thread except the JSON encoding, measured on a 428-thread catalog).
