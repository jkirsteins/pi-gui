## Why

The decisions list has two rows for questions: "Questions" and "Subtask questions". On any one thread only one of them does anything, and the user does not care which lead asks a question. The user decided: a question is a question.

No backlog task is linked; the user asked for this change directly.

## What Changes

- Ten decision types. "Subtask questions" is removed from Settings, from the thread's Decisions control and from the phone's lists.
- In an epic, a subtask lead's card is routed by its own type: a plain `ask_user` question by "Questions", an out-of-scope `ask_user` question by "Backlog and out-of-scope findings".
- Every type starts at "Ask me". With the defaults, a subtask lead's question now shows to the user in the workflow thread. The workflow lead answers it only when "Questions" is "Lead decides" for the workflow thread.
- The phone protocol is unchanged. Its decision type list keeps `subtask_question` for decision entries written before this change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lead-decisions`: ten decision types, every default "ask".
- `epic-workflow`: a subtask lead's `ask_user` card has its own type; the default settings show a subtask question to the user.
- `desktop-remote-api`: a thread's and a project's decision rows are the ten types.
