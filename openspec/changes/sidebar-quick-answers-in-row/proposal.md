# Proposal

## Why

The experimental sidebar quick answers confuse users in two ways. The question and its buttons show as a separate block under the thread row, so it is not clear which thread they belong to. After a click, the question disappears at once, but the row changes only later, so nothing shows that the answer was taken (backlog task TASK-351).

## What Changes

- The quick answer shows inside its thread's row, as one unit: the thread title, then the question in short form, then its two options. It shares the row's hover and focus styling.
- After a click, the row keeps the question and shows the chosen answer, a spinner and visible progress text ("Merging...", "Archiving...", or "Answering..."), until the outcome lands. The pending area has an accessible name that says what is happening.
- The row settles in one step: an archived thread leaves the list, a merged thread shows its new state, and a declined question returns the row to normal.
- A failed answer shows the failure in the row and asks again: when the runtime fails to take the answer, the card stays open; when the archive fails, the lifecycle plugin offers the archive card again.
- A sender gives an option progress text with a new select option, `quickAnswerProgress`. An option with progress text keeps the row pending until the thread's next run ends, the thread is archived, or the task archive fails. The lifecycle plugin gives "Merge" the text "Merging..." and "Archive task" the text "Archiving...".
- The sidebar answers through a new main call, `answerQuickQuestion`, which returns when the outcome lands. It closes the card only after the runtime took the answer. The in-thread card keeps its current call.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sidebar-quick-answers`: the row requirement now puts the quick answer in the row and keeps its progress until the outcome lands (new scenarios for the layout and Keep open; the merge and archive scenarios get new checks); a new requirement for a failed answer (runtime failure or failed archive); two scenarios reworded from "under the lead's row" to "in the lead's row".

## Impact

- Renderer: `apps/desktop/src/features/threads/sidebar.tsx`, `apps/desktop/src/styles/sidebar.css`, `apps/desktop/src/app/actions/action-keys.ts`.
- Renderer styles: `apps/desktop/src/styles/actions.css`. The rule that widens the row grid for a labelled action indicator must match only the indicator in the row's trailing area, so the in-row quick-answer spinner (which also has a visible label) does not change the row's grid columns.
- Contracts and IPC: `packages/session-driver/src/types.ts`, `apps/desktop/contracts/ipc.ts`, `apps/desktop/electron/preload.ts`, `apps/desktop/electron/ipc/register-desktop-ipc.ts`.
- Runtime: `packages/pi-sdk-driver/src/session-supervisor.ts` forwards `quickAnswerProgress`.
- Main: `apps/desktop/electron/application/app-store.ts`, `apps/desktop/electron/workspace/app-store-workspace.ts`, `apps/desktop/electron/main.ts` (task archive reports failure; two test hooks), `apps/desktop/electron/orchestration/orchestration-runtime.ts`.
- Lifecycle plugin: `plugins/lifecycle/extensions/lifecycle.ts`.
- Tests: `apps/desktop/tests/core/sidebar-quick-answers.spec.ts`, plus channel updates in `apps/desktop/tests/core/remaining-responsive-actions.spec.ts` and `apps/desktop/tests/unit/remaining-action-calls.spec.ts`.
