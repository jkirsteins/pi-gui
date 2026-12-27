## Why

An epic workflow stalled for about 5 hours. The reviewer of subtask TASK-473.17 ran `git add -f` on its review log. The forced-git guard showed the card "Allow a forced git command?" in the reviewer's own thread. Nothing showed in the subtask lead's thread or in the workflow thread, so the user did not see it until they went looking.

Today pi-gui lifts cards only from an epic's subtask leads to the workflow thread. A worker's or a helper's card stays in its own thread. Outside epics, no card is lifted at all. Workers cannot call `ask_user`, but guard prompts and other cards still open in their own thread.

The rule the user wants: every thread that needs the user's input gets it through its one entry point. For a plain task that is the task lead. For an epic it is the workflow thread. This finishes TASK-228 ("one human entry point per piece of work") for cards.

No backlog task is linked; the user chose to continue without one.

## What Changes

- A card of a worker or a helper, at any depth under a task lead, also shows in its entry point: the task lead's thread in a plain task, the workflow thread in an epic. All cards count: choices, confirmations and text prompts, guard prompts included.
- The copy says which thread raised it: the worker's role label ("Reviewer") or the helper's title, and in an epic also the subtask. The raising thread still shows its own card. A subtask lead's thread still shows no card.
- Answering in either place answers the original card once. The other copy closes. For a choice or a confirmation, the entry point's transcript keeps a record of the card, and that record shows the outcome.
- A new decision type "Sub-thread cards" (`subthread_card`) in the lead decision settings, default "Ask me".
  - "Ask me": the card waits for the user in the entry point.
  - "Lead decides": the entry point's agent gets the card as a message and answers it with `answer_subtask_question`, with a reason, a cost and an impact. The answer shows as a decision entry. Text prompts always wait for the user.
  - The setting is read once, at the entry point: the workflow thread's settings in an epic, the task lead's settings in a plain task.
- A card still open when pi-gui restarts reaches the entry point again. The existing cut-off re-ask makes the raising thread ask again, and the new card is routed like any other.
- Phone parity, at remote protocol version 15:
  - A phone at version 15 gets the "Sub-thread cards" row in its Decisions sheets, reads and sets it through the desktop's paths, and gets `subthread_card` decision entries.
  - A phone older than 15 gets neither, because its protocol does not know the type and would drop the whole message. It keeps working as today.
  - A sub-thread card and its question record carry the raising thread's label (`from`) to every phone. The phone core and the iOS app show it. An older phone ignores the field.

Not changing: workers still cannot call `ask_user`; the forced-git guard stays the same; threads that belong to no task or workflow keep their cards where they are; notifications still name the thread that raised the card.

## Capabilities

### New Capabilities

- `sub-thread-cards`: worker and helper cards show at their entry point, are answered there once, can be answered by the entry point's agent on "Lead decides", and come back after a restart.

### Modified Capabilities

- `lead-decisions`: a twelfth decision type, "Sub-thread cards", default "Ask me".
- `epic-workflow`: `answer_subtask_question` also answers sub-thread cards whose entry point is the caller.
- `desktop-remote-api`: from version 15 the phone gets the "Sub-thread cards" row and its entries; every phone gets the raising thread's label.
- `remote-protocol`: version 15 with the `subthread_card` type and an optional `from` on cards and question entries.
- `remote-client-core`: the card and question views carry `from`.
- `ios-app`: the card bar and question records show `from`.

## Impact

- `apps/desktop/contracts/workflow-cards.ts`, `task-threads.ts`, `lead-decisions.ts`: the shared routing function, the drawn cards, the new type.
- `apps/desktop/electron/workflows/app-store-workflows.ts`, `workflow-runtime.ts`, `apps/desktop/electron/application/app-store.ts`: relay, mirrored records and answers for every thread that has an entry point.
- `packages/session-driver`, `packages/pi-sdk-driver`: a question record carries the raising thread's label.
- `apps/desktop/src/features/extensions/question-card.tsx`, `extension-session-ui.tsx`, `apps/desktop/src/features/conversation/question-record.tsx`: the label.
- `plugins/lifecycle/src/decisions.ts`: the mirrored type list.
- `apps/desktop/electron/remote/phone-decisions.ts`, `phone-projection.ts`, `phone-questions.ts`, `phone-view.ts`: the version 15 gate and the label.
- `crates/pi-remote-protocol` (envelope, version, README, generated types), `crates/pi-remote-core` (views, typegen), `apps/ios/Pi/Views/CardBar.swift`, `QuestionView.swift`, `ThreadScreen.swift`.
