# Proposal

## Why

When a task's work comes from a backlog task (for example TASK-77), nothing in the app shows which one. The ID only appears in commit messages, so the user cannot tell from the sidebar which backlog task a thread is working on. The sidebar row is already crowded (status, title, worker count, stage badge, worktree icon, time), so putting the ID on the title line would truncate titles even sooner.

## What Changes

- The lead can record the backlog task the work comes from: `set_stage` gets an optional `backlog_task` parameter (for example `TASK-77`). It is stored in the task state and kept on later `set_stage` calls. An ID that is not in `<PREFIX>-<number>` form (with optional `.<number>` parts) is refused.
- When a backlog task is recorded, thread titles carry its ID: the lead becomes `[Build] TASK-77: Fix pnpm check on jk`, and worker threads started in that task become `Implementer: TASK-77: Fix pnpm check on jk`. Without a backlog task, titles stay as they are today.
- The lead's instructions tell it to pass `backlog_task` whenever the work comes from a backlog task.
- The sidebar takes the ID out of the title and shows it as a subtitle line under the title, so the title keeps its full width. Rows without an ID keep their single line. The title's tooltip shows the full raw title.

## Capabilities

### New Capabilities

- `backlog-task-link`: recording which backlog task a lifecycle task works on, and putting its ID into lead and worker thread titles.
- `sidebar-backlog-task`: showing a thread's backlog task ID as a subtitle under its title in the sidebar.

### Modified Capabilities

None.

## Impact

- `plugins/lifecycle`: task state (`src/state.ts`), thread naming (`src/roles.ts`), the `set_stage` tool and worker naming in `extensions/lifecycle.ts`, prompts `lead.md` and `backlog.md`, new test `test/backlog-task.test.ts`.
- `apps/desktop`: title parsing in `src/features/threads/stage-title.ts`, the sidebar row in `src/features/threads/sidebar.tsx`, `src/styles/sidebar.css`, new tests `tests/unit/stage-title.spec.ts` additions and `tests/core/sidebar-backlog-task.spec.ts`, and a `test:core:sidebar-backlog-task` script in `apps/desktop/package.json`.
- Out of scope: the chat header (it shows the raw title, which already contains the ID), and renaming worker threads that were started before the ID was recorded.
