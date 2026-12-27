# One "Questions" decision type

## Intent

The decisions list has two rows for questions: "Questions" (a lead's own questions) and "Subtask questions" (the questions of subtask leads in an epic). The user does not care which lead asks. A question is a question: one row decides whether it comes to the user or a lead answers it.

## Goals

- The decisions list has ten rows. "Subtask questions" is gone, on the desktop and on the phone.
- In an epic, a subtask lead's card is routed by its own type. A plain question follows "Questions". An out-of-scope question follows "Backlog and out-of-scope findings".
- "Ask me" shows the card to the user in the workflow thread. "Lead decides" sends it to the workflow lead, which answers it and posts a decision entry, as today.

## Non-goals

- The tool `answer_subtask_question` keeps its name and its parameters.
- The phone protocol does not change. Its `DecisionType` keeps the id `subtask_question`, so decision entries written before this change still load. No row uses it.
- No change to who decides: a subtask lead still never decides, and only the workflow thread's settings count in an epic.

## Anti-goals

- A subtask question must never be lost or answered twice because its type changed while the card was open.
- A saved setting of another type must not change.

## What changes for a user

With the defaults, "Questions" is "Ask me". Subtask questions in an epic now show to the user in the workflow thread. Before this change the workflow lead answered them by default. A user who wants the workflow lead to answer subtask questions sets "Questions" to "Lead decides" for the project or pins it in the workflow thread. That is not the old default: on "Lead decides" the workflow lead also decides its own questions and cannot ask the user. The old middle mode, where the workflow lead answered the clear questions and asked the user about the rest, no longer exists.

## Approaches

1. One row, a question is a question (picked by the user). "Ask me" brings every question to the user, whichever lead asked. More cards in epics by default.
2. Keep the filter: subtask questions always go to the workflow lead first, and "Questions" only covers the workflow lead's own questions. No default change, but a subtask question is still a special case without a row. Rejected by the user.

## Decisions

1. The type list in `apps/desktop/contracts/lead-decisions.ts` and its mirror in `plugins/lifecycle/src/decisions.ts` lose `subtask_question`. Every default is "ask".
2. The type of a card (one function, `cardDecisionType` in `apps/desktop/contracts/workflow-cards.ts`): its `decisionType` when that is a known type; else `question` for an `ask_user` card (`askUser`), which covers a card opened by an older build; else none. A card with no type never goes to the workflow lead.
3. A saved `subtask_question` default or pin is dropped on load (`toDecisionValues` already drops unknown ids). No migration: the removed row's old default ("lead") is not carried over to "Questions".
4. The relay message of a question (`questionNotice`) ends like the message of every other card the workflow lead decides: "Answer it with answer_subtask_question, decided_by workflow, with a reason, a cost and an impact. The answer can be one of the options or your own text."
5. The workflow agent's instructions say "The user decides every type. Every card of a lead shows to the user in this thread." when no type is "Lead decides".
6. A decision entry the workflow lead posts for a relayed question has the type `question` and the label "Questions". Old entries keep the type `subtask_question` and their saved label "Subtask questions".

## Left to the builder

- The exact wording of test names.
- Whether the epic end-to-end tests set "Questions" through the Settings page or through a pin.
