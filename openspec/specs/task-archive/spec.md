# task-archive Specification

## Purpose

Defines how a finished task is closed: its lead thread offers to archive the task once, and the app archives the lead and every thread it started when the user accepts.

## Requirements

### Requirement: Accepting archives the whole task

When the user picks "Done and archive" on a Done card, or "Merge and archive" on the merge card, the app SHALL archive the lead thread and every thread it started once the lead's run that applied Done ends, with the same result as the sidebar's Archive: the threads keep their history, leave the open list, and the window showing the lead shows the New thread screen. No archived thread SHALL be left running or with an open question.

#### Scenario: Archive task

- **WHEN** the desktop app opens a task worktree at stage monitor with the real lifecycle plugin, a scripted model and a fake `gh` first on `PATH` that reports the branch's pull request #21 as MERGED; the lead has started a worker thread; the scripted model calls `set_stage` with `stage: "done"` and a summary; and the user ticks "Done and archive" on the card "PR #21 merged. Mark <task> done?" and clicks Send
- **THEN** the lead and the worker are both archived, the window's active view is the New thread screen, neither thread is running, and no thread has an open question
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/archive-finished-task.spec.ts -g "done and archive archives the lead and its workers and shows New thread"`

### Requirement: A plugin can archive only its own thread

The app SHALL let an extension running in a thread ask for that thread to be archived by emitting the `pi-gui:archive-task` event on the extension event bus with that thread's session id. The app SHALL archive it the same way as the sidebar's Archive, and SHALL ignore a request whose session id is missing or is not the id of the thread the extension runs in.

#### Scenario: Request from the thread itself and from elsewhere

- **WHEN** the event is emitted in a thread once with that thread's own session id, once with another thread's session id, and once without a session id
- **THEN** only the first request archives a thread, and the thread archived is the one the extension runs in
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-task-request.spec.ts -g "an archive request archives only the thread that sent it"`
