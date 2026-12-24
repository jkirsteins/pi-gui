# task-archive Specification

## Purpose

Defines how a finished task is closed: its lead thread offers to archive the task once, and the app archives the lead and every thread it started when the user accepts.

## Requirements

### Requirement: Accepting archives the whole task

When the user picks "Done and archive" on a Done card or "Merge and archive" on the merge card, the app SHALL at once hide the lead and every thread it started, and the window showing the lead SHALL move on. The lead's run SHALL go on. When the run that applied Done ends, the app SHALL archive them like the sidebar's Archive, leaving none running or with an open question. If the run ends without asking for the archive, or the archive fails, the threads not archived SHALL be listed again.

#### Scenario: Archive task

- **WHEN** the desktop app opens a task worktree at stage monitor with the real lifecycle plugin, a scripted model and a fake `gh` first on `PATH` that reports the branch's pull request #21 as MERGED; the lead has started a worker thread; the scripted model calls `set_stage` with `stage: "done"` and a summary, and its reply after the `set_stage` result is held; the user ticks "Done and archive" on the card "PR #21 merged. Mark <task> done?" and clicks Send; and later the held reply is released
- **THEN** while the reply is held, the lead's status is running, the sidebar shows no row for the lead, main's state marks the lead `archivePending` and does not archive it, and the window's active view is the New thread screen (the worker may already be archived: the existing stand-down on Done archives it)
- **AND** after the release, the lead and the worker are both archived and neither is marked `archivePending`, the window's active view is the New thread screen, neither thread is running, and no thread has an open question
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/archive-finished-task.spec.ts -g "done and archive archives the lead and its workers and shows New thread"`

#### Scenario: A stopped run lists the task again

- **WHEN** the same task is set up as in "Archive task", the scripted model's reply after the `set_stage` result is held, the user ticks "Done and archive" and clicks Send, and then the test stops the lead's run through the window's API (`selectSession` for the lead, then `cancelCurrentRun`)
- **THEN** after the lead's run has ended, the lead is not archived, and neither the lead nor the worker is marked `archivePending` in main's state (the worker stays archived by the existing stand-down on Done)
- **AND** the sidebar shows a row for the lead outside the Archived group
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/archive-finished-task.spec.ts -g "a stopped run after done and archive lists the task again"`

### Requirement: A plugin can archive only its own thread

An extension in a thread SHALL be able to ask for that thread's archive by emitting `pi-gui:archive-task` on the extension event bus with the thread's session id, and to announce it by emitting `pi-gui:archive-task-pending` with that id. The app SHALL archive the thread like the sidebar's Archive, or hide it as in "Accepting archives the whole task". The app SHALL ignore either event when its session id is missing or is not the thread's own.

#### Scenario: Request from the thread itself and from elsewhere

- **WHEN** each of the two events is emitted in a thread once with that thread's own session id, once with another thread's session id, and once without a session id
- **THEN** only the two events with the thread's own session id reach the app, each once and for the thread the extension runs in
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-task-request.spec.ts -g "archive and pending requests act only for the thread that sent them"`
