## Why

Today a click on a card option answers at once, and a typed reply answers instead of the options. So the user cannot pick an option and add context ("approve, but rename X"). On approval, merge and archive cards they cannot answer "neither, here is what I want" while the card is in view (TASK-342).

Also, a lead's `set_stage` with stage `done` applies at once, with no card, for all three endings. The lead decides alone that a task is finished. The user then gets a second card, "Task done. Archive this thread?". The user wants Done to need their approval, with at most one card per task end.

## What Changes

Part 1: cards above the composer (TASK-342)

- Every question card shows its options one per row, each with a checkbox mark. A confirmation shows one option, "Confirm".
- A click or Space on an option ticks it. On a ticked option it unticks it. Ticking one option unticks the others. A tick never answers the card.
- Under the options the card has a text field "Add more context, if you want..." and a Send button.
- Send with a ticked option answers the card with that option. Typed text reaches the thread that asked together with the answer.
- Send with text and no option closes the card without an answer and delivers the text as the user's reply. The card's action (approve, merge, done) does not run.
- An extension can ask to receive the typed text with the answer (`onNote` in the `select` options). The merge card uses this, so its `merge-approved` message carries the text.
- The sidebar quick answer accepts a marked select with two or three options, so the merge card keeps its quick answer.

Part 2: Done needs the user's approval

- `set_stage` with stage `done` shows a Done card and waits. Only the user's choice on the card moves the task to Done. A closed card or a typed reply leaves the task unchanged.
- The merge card gets the options "Merge and archive", "Merge, keep open" and "Not yet". A Merge option also approves Done for that pull request and records the archive choice. After the merge, `set_stage` done applies with no second card.
- The Done card for a merge without that approval, a completed task, a closed task, and a change of ending. Leads offer "Done and archive" and "Done, keep open". Epic workflow leads offer only "Mark done". A change of ending offers only "Change ending".
- An epic workflow's automatic merge also approves Done for that pull request.
- **BREAKING** The "Task done. Archive this thread?" card is removed. Its choice moves into the merge and Done cards. "Done and archive" archives the lead when its run ends.
- The lead prompt says that `set_stage` done asks the user, and that the lead never treats Done as decided by itself.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-questions`: cards tick options and send an option, text, or both; the specs that click Confirm or an option now tick and send.
- `epic-workflow`: the workflow thread's lead cards are answered by tick and send.
- `sidebar-quick-answers`: two or three options; the merge card's new options; no archive card.
- `task-stages`: the merge card's options and recorded approval; Done needs the user's approval; ending and switching endings go through the card.
- `task-archive`: the archive card is removed; "Done and archive" archives the task.
- `task-recap`: the Done card shows the pull request and the summary, in place of the archive card.
- `role-instructions`: the lead's Done and ending instructions say `set_stage` done asks the user.
- `desktop-notifications`: the lead's notification rule names the Done cards instead of the archive offer card; the archive offer scenario is removed.

## Impact

- Renderer: `apps/desktop/src/features/extensions/question-card.tsx`, `apps/desktop/src/app/use-app-actions.ts`, `apps/desktop/src/app/App.tsx`, card styles.
- Main and IPC: a new `answerQuestionCard` call in `apps/desktop/contracts/ipc.ts`, `apps/desktop/electron/preload.ts`, `apps/desktop/electron/ipc/register-desktop-ipc.ts`, `apps/desktop/electron/ipc/request-validation.ts`, and `apps/desktop/electron/conversation/app-store-composer.ts`; `apps/desktop/contracts/question-dialogs.ts` (quick answer rule).
- Driver: `packages/session-driver/src/types.ts` (`note` on an answer, `takesNote` on a select), `packages/pi-sdk-driver/src/session-supervisor.ts`.
- Lifecycle plugin: `plugins/lifecycle/extensions/lifecycle.ts`, `plugins/lifecycle/src/state.ts`, `plugins/lifecycle/src/gates.ts`, `plugins/lifecycle/src/archive-offer.ts` (deleted), `plugins/lifecycle/prompts/lead.md`.
- Tests: new and updated e2e tests in `apps/desktop/tests/core/`, plugin tests in `plugins/lifecycle/test/`. Every existing test that answers a card by one click, or calls `set_stage` with stage `done`, is updated.
- Out of scope: TASK-366 (rescue hatch), real multi-select, new card kinds, the new-thread prompt-refine card.
