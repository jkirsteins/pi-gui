# Proposal

## Why

The experimental sidebar quick answers confuse users in two ways. The question and its buttons show as a separate block under the thread row, so it is not clear which thread they belong to. After a click, the question disappears at once, but the row changes only later, so nothing shows that the answer was taken (backlog task TASK-351).

Since the first design, the base branch changed the cards: the archive card is gone, and the merge card, the only quick answer left, has three options ("Merge and archive", "Merge, keep open", "Not yet"). This change is redesigned for that.

## What Changes

- The quick answer shows inside its thread's row, as one unit: the thread title, then the question in short form, then its options. It shares the row's hover and focus styling.
- After a click, the row keeps the question, marks the chosen option, disables all options and shows a spinner with visible progress text until the outcome lands: "Merging..." for "Merge, keep open", "Merging and archiving..." for "Merge and archive", "Answering..." for "Not yet". The group's accessible name says what is happening.
- The row then settles in one step: "Merge, keep open" -> the Merged state; "Merge and archive" -> the row leaves the list; "Not yet" -> the row returns to normal.
- A runtime failure of the answer keeps the card and shows the error in the row. A failed archive after "Merge and archive" shows the error in the row, and the row returns to its Merged state.
- A sender gives an option progress text with a new select option, `quickAnswerProgress`. An option with progress text keeps the row pending until the thread's next run ends; when that run asks for a task archive, until the archive ends. The lifecycle plugin sets it on the merge card.
- The sidebar answers through the existing card answer call, `answerQuestionCard`, with a new flag `untilOutcome`. With it, main closes the card only after the runtime took the answer and returns when the outcome lands. The in-thread card does not set the flag and keeps its behaviour.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sidebar-quick-answers`: "A sidebar quick answer button answers its card" now puts the quick answer in the row and keeps its progress until the outcome lands (new scenarios for the layout, Merge and archive, and Not yet; the merge scenario gets new checks); a new requirement for a failed answer (runtime failure or failed archive); two scenarios reworded from "under the lead's row" to "in the lead's row".

## Impact

- Renderer: `apps/desktop/src/features/threads/sidebar.tsx`, `apps/desktop/src/styles/sidebar.css`, `apps/desktop/src/app/actions/action-keys.ts`.
- Renderer styles: `apps/desktop/src/styles/actions.css`. The rule that widens the row grid for a labelled action indicator must match only the indicator in the row's trailing area, so the in-row quick-answer spinner (which also has a visible label) does not change the row's grid columns.
- Contracts and IPC: `apps/desktop/contracts/question-dialogs.ts`, `packages/session-driver/src/types.ts`, `apps/desktop/contracts/ipc.ts`, `apps/desktop/electron/ipc/request-validation.ts` (the `untilOutcome` flag on `answerQuestionCard`). No new IPC channel.
- Runtime: `packages/pi-sdk-driver/src/session-supervisor.ts` forwards `quickAnswerProgress`.
- Main: `apps/desktop/electron/application/app-store.ts`, `apps/desktop/electron/conversation/app-store-composer.ts`, `apps/desktop/electron/workspace/app-store-workspace.ts`, `apps/desktop/electron/main.ts` (the task archive reports failure and marks a pending answer; test hooks).
- Lifecycle plugin: `plugins/lifecycle/extensions/lifecycle.ts` (progress texts on the merge card).
- Tests: `apps/desktop/tests/core/sidebar-quick-answers.spec.ts`, `apps/desktop/tests/unit/question-dialogs.spec.ts`, plus channel updates in `apps/desktop/tests/core/remaining-responsive-actions.spec.ts` and `apps/desktop/tests/unit/remaining-action-calls.spec.ts`.
