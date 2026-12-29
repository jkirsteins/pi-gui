## Why

The decisions list has two rows that say nothing about the subject of a card: "Questions" (a lead's free question) and "Sub-thread cards" (every card of a worker or a helper). The user cannot decide what to delegate from these names: a worker's card about a merge is a merge decision, not a "sub-thread card".

The user decided: merge the two rows into one group, "any question that fits no other row", and give a sub-thread card the same type a lead's card of that subject has.

No backlog task is linked; the user asked for this change directly.

## What Changes

- Ten decision types. "Sub-thread cards" (`subthread_card`) is removed from Settings, from the thread's Decisions control and from the phone's lists.
- "Questions" is now "Other questions". The id stays `question`. It covers every card that has no type of its own.
- One rule gives the type of every card, whatever thread raised it (a task lead, a subtask lead, a worker, a helper): the card's own `decisionType`, else `question`. One function holds the rule. The routing, the drawn cards, the notifications and the decision entries all use it.
  - A worker's card about a merge follows the "Merge" row of its entry point.
  - A worker's guard prompt ("Allow a forced git command?") follows "Other questions".
- The setting is read where it is read today: at the entry point (the workflow thread in an epic, the task lead in a plain task). Only the row changes.
- A decision entry for a sub-thread card carries the card's type, not `subthread_card`.
- **BREAKING** for one case in an epic: a choice or a confirmation of a subtask lead that has no `decisionType` and is not an `ask_user` card (for example the lead's own guard prompt or the lifecycle setup card) went to the user always. It now follows "Other questions" of the workflow thread, like every other untyped card.
- A saved value for `subthread_card` (a project default or a thread pin) is dropped when the settings are read. It is not copied to `question`.
- Agent-facing text follows the rule: the description of `answer_subtask_question`, the workflow agent's instructions, and the message that sends a card to an entry point. That message tells the agent to ask the user first only while the entry point's "Other questions" is "Ask me": on "Lead decides" the entry point's own `ask_user` shows no card.
- Phone: the desktop sends no "Sub-thread cards" row to any phone and refuses a command that sets it. The protocol version stays 15. The protocol keeps the `subthread_card` variant, marked as no longer sent in a row: a phone must still read it from an older desktop, and from a decision entry saved under it. The desktop still sends such a saved entry to a phone from version 15, as it does for the removed `subtask_question`.

Not changing: which cards reach the entry point; the `from` label; the texts on the cards; one answer answers a card once; the restart behaviour; text prompts always wait for the user; a thread's own card in its own thread always waits for the user; workers cannot call `ask_user`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lead-decisions`: ten decision types; `question` is "Other questions"; one rule gives the type of every card.
- `sub-thread-cards`: a sub-thread card follows the row of its own type at the entry point.
- `epic-workflow`: an untyped choice or confirmation of a subtask lead follows "Other questions"; the workflow agent's instructions name the new row and cover cards of workers and helpers.
- `desktop-remote-api`: no phone gets a "Sub-thread cards" row; saved entries of the removed type still go to a phone from version 15.
- `remote-protocol`: the `subthread_card` variant stays, and a desktop no longer sends it in a row.

## Impact

- `apps/desktop/contracts/lead-decisions.ts`, `plugins/lifecycle/src/decisions.ts`: the type list and the label.
- `apps/desktop/contracts/workflow-cards.ts`: `cardDecisionType` and the one check for "goes to the entry point's agent".
- `apps/desktop/electron/workflows/app-store-workflows.ts`, `workflow-runtime.ts`, `workflow-agent-prompt.ts`: the entry type and the agent-facing text.
- `apps/desktop/electron/remote/phone-decisions.ts`, `phone-view.ts`, `phone-projection.ts`: no version gate for rows.
- `crates/pi-remote-protocol`: doc comments, README and generated types only.
- The Settings page, the Decisions control, the phone core and the iOS app need no code change: they show the rows and labels they get.
