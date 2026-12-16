## Why

A question card in the message box shows everything: the heading, the markdown context, diagrams, and for approvals the Proposal, Specs and Changes tabs. On a small screen the card covers the transcript. The user cannot scroll up for context while they answer (TASK-417).

The transcript can scroll and works on any screen size. So the question's content moves into the transcript, and the card keeps only the place where the user answers.

## What Changes

- While a question is open, its record in the transcript is drawn open, where the question was asked. It shows the heading, a "Waiting for your answer" label, the context and message as markdown (with diagrams and images), or the tabs in place of the message. The tabs work as today: folded or two-pane outlines, "Source diff", word-level change rows.
- The card in the message box holds only the heading, the subtask label in a workflow thread, the options, Dismiss or Cancel, the pending and error feedback, and a new "Show in transcript" button. The message box's own text field and send button answer the card, as they do on `jk`. The button scrolls the transcript to the question.
- Once answered, the record collapses to its one-line form with the outcome, as today. Expanding it shows the context and, new, the tabs as they were asked.
- **BREAKING (session data)** A confirmation's tabs are now saved in its record in the session file. Records written before this change have no tabs and show the message, as today.
- In an epic workflow thread, a lead's confirmation or choice for the user is also recorded in the workflow thread's session, as if the workflow thread had asked it, with the subtask's ID and title. It is drawn there like the thread's own questions. The answer still goes to the lead. The lead's own transcript keeps its own record.
- The driver gets one new method, `appendQuestionRecord`, to write such a record into another thread's session. It never marks the question open for that thread, so it is never asked again after a restart.

Not changing: how questions are asked and answered (options toggle, sending from the message box, typed reply, Stop, archive, restart recovery), text and editor prompts (they stay modal), sidebar quick answers, the phone app, and `ask_user` questions that a lead sends to the workflow agent.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-questions`: the card holds only the answer controls; the question's content, tabs included, is drawn in its open record in the transcript; records keep tabs; records can be written for another thread.
- `epic-workflow`: a lead's question for the user is also recorded and drawn in the workflow thread's transcript, labelled with the subtask.
- `inline-images`: images in a question's context show in its record in the transcript, not in the card.
- `transcript-diagrams`: diagrams in a question's tabs show in its record in the transcript, not in the card.

## Impact

- Driver: `packages/session-driver/src/transcript.ts` (record types, `questionOf`), `packages/pi-sdk-driver/src/session-supervisor.ts` and `session-supervisor-utils.ts` (tabs and subtask in records, `appendQuestionRecord`), `pi-sdk-driver.ts`, `process/protocol.ts`.
- Main: `apps/desktop/electron/runtime/runtime-driver.ts`, `apps/desktop/electron/workflows/app-store-workflows.ts`, `apps/desktop/electron/application/app-store.ts`.
- Renderer: `question-card.tsx`, `question-record.tsx`, a new `question-content.tsx`, `timeline-turns.ts`, `use-timeline-rows.ts`, `App.tsx`, styles.
- Tests: question card, record, long dialog, approval layout, change view, inline image, diagram and epic workflow suites. Suites that inject a question through the main test hook also inject its record.
- Session files grow by the size of each approval's tabs: 31 KB median, 80 KB at the 90th percentile, 208 KB at most, measured on 161 archived changes.
