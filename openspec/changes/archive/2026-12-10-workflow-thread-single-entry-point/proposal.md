## Why

In an epic workflow, each subtask lead asks the user in its own thread today. Its `ask_user` questions, its design approval card, its merge card and its archive offer all show up in the lead thread. The board only says "Needs you", and the workflow thread itself asks nothing. The user has to open each lead to answer it. The user wants one entry point: they talk only to the workflow thread, and the workflow manages the leads for them, including merging finished work and tidying up finished leads.

## What Changes

- A lead's `ask_user` question goes to the workflow thread's agent, as a message. The agent answers it with a new tool, `answer_subtask_question`, when the epic and what it knows make the answer clear. Otherwise it asks the user with its own `ask_user` card first and passes on their answer. The answer comes back to the lead as the result of its `ask_user` call. Every answer is shown in the workflow thread with the subtask, the question, the answer, who decided and a one-line reason.
- The workflow thread gets its own instructions, only in threads that run a workflow: stay in scope, prefer the smallest change, one small pull request per subtask, when to ask the user instead of answering, and that every answer is recorded.
- Every other card a lead opens (the design approval, the plan approval, any other confirm, pick or text prompt) shows in the workflow thread, labelled with the subtask's ID and title. The user's answer there goes to the lead's own card. The workflow agent cannot answer these cards.
- A lead thread of a workflow shows no card and has no waiting mark in the sidebar. The workflow thread's row gets the waiting mark instead. A desktop notification for a lead's card opens the workflow thread, and a lead's `ask_user` question sends no notification.
- Starting a workflow is the user's standing approval to merge its leads' pull requests. When a lead's pull request is open, ready, without conflicts, every check passed and the review has no open blocking finding, the lifecycle plugin tells the lead to merge, with no card. Otherwise nothing is merged. A blocked merge is reported to the workflow thread.
- When a subtask ends merged or completed, pi-gui archives its lead thread and the lead's workers, with no card. Leads that ended closed or failed stay. Archived threads can be restored. Nothing is deleted.
- The board's "Needs you" counts only cards that wait for the user. The "Approve N designs" button keeps working.
- pi-gui starts each lead with the app-owned flag `pi-gui-workflow-lead`. With it, the lifecycle plugin gives the lead a "workflow lead" section in its instructions, words the `ask_user` answer as coming from the workflow thread, merges on the standing approval, and makes no archive offer at Done.
- Threads that are not leads of a workflow behave exactly as before: they keep the merge card and the archive offer.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `epic-workflow`: lead questions go to the workflow agent, which has its own instructions and records each answer; lead cards show in the workflow thread; leads show no card or waiting mark; workflow leads get their own instructions and merge on a standing approval; finished leads are archived; "Needs you" counts only cards for the user.
- `task-archive`: the lead of an epic workflow subtask is not offered the archive.

## Impact

- `apps/desktop/electron/workflows/` (relay of questions, the new tool and its record, the workflow agent's instructions, the lead flag, the archive of finished leads), `apps/desktop/electron/runtime/runtime-bridges.ts`, `apps/desktop/electron/main.ts`, `apps/desktop/electron/application/app-store.ts`, `apps/desktop/electron/workspace/app-store-worktree.ts`, `apps/desktop/electron/platform/notification-manager.ts`.
- `apps/desktop/contracts/` (a new pure module that decides where a card shows, one new field on a workflow node), `apps/desktop/src/app/App.tsx`, `apps/desktop/src/features/extensions/question-card.tsx`, `apps/desktop/src/features/extensions/extension-session-ui.tsx`, `apps/desktop/src/features/threads/thread-groups.ts`, `apps/desktop/src/features/workflows/workflow-board.tsx`.
- `packages/session-driver/src/types.ts` and `packages/pi-sdk-driver/src/session-supervisor.ts`: a `select` request carries an optional `askUser` mark.
- `plugins/lifecycle/` (`lifecycle.ts`, `src/ask.ts`, `src/archive-offer.ts`, a new prompt `prompts/workflow-lead.md`).
- No change to how subtasks are scheduled or started, apart from the flag on the new lead.
