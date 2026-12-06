# Proposal

## Why

When a task reaches Done, the lead asks "Archive the worker threads?" and then tells the user to archive the lead thread by hand from the sidebar. That is two steps for one decision. Archiving the lead from the sidebar already takes its workers with it, so the worker-only question is pointless. The lead cannot archive itself because it is mid-turn while it asks, so the app has to do the archive after the user answers (backlog TASK-70).

## What Changes

- When a lead's task is at Done and the lead's turn has fully settled, the lifecycle plugin shows a question card in the lead's thread: "Task done. Archive this thread and its worker threads?" with the options "Archive task" and "Keep open". The plugin raises it itself; the lead is not told to ask.
- "Archive task" makes the app archive the lead and every thread it started, exactly like Archive in the sidebar, and the window showing the lead goes to the New thread screen.
- "Keep open" is remembered in the task state and the card is not shown again for that task. Dismissing the card (or it being closed in any other way) is "not now": the card comes back after the lead's next turn.
- A plugin asks the app to archive its own thread through an event on the extension event bus (`pi-gui:archive-task`). The app only archives the thread that sent the event.
- Archiving a thread closes its open questions, so an archived thread never keeps a pending card.
- The lead's Done instructions no longer ask about archiving workers, no longer call `archive_child_threads`, and no longer tell the user to archive the lead from the sidebar.

Out of scope: archiving without asking; deleting the task's worktree or branch; stopping a PR Babysitter's scheduled task when its thread is archived (TASK-87.x); which thread is selected behind the New thread screen after archiving a family (TASK-110, depends on open PR #16).

## Capabilities

### New Capabilities

- `task-archive`: offering to archive a finished task from its lead thread, and how the app archives a thread when a plugin running in that thread asks.

### Modified Capabilities

- `user-questions`: archiving a thread closes its open questions.
- `role-instructions`: the lead's Done step no longer asks about archiving.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts`, `plugins/lifecycle/src/` (offer decision, task state field), `plugins/lifecycle/prompts/lead.md`, plugin tests.
- `apps/desktop/electron/orchestration/orchestration-runtime.ts` (listen for the archive event), `apps/desktop/electron/main.ts` (bridge it to the user archive inside a window action), `apps/desktop/electron/workspace/app-store-workspace.ts` (close questions on archive).
- New desktop tests: `apps/desktop/tests/core/archive-finished-task.spec.ts`, `apps/desktop/tests/unit/archive-task-request.spec.ts`; additions to `apps/desktop/tests/core/question-cards.spec.ts`.
