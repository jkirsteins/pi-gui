## Why

When a task is archived its folders are removed, and nothing says afterwards what the task cost: how long it took, in which stages, on which models, and how much disk space it held. The user asked (2027-01-01) for a closing summary such as "we spent X min working, Y min reviewing, used models Z and W, and cleaned up XX GB". The user also agreed that the app writes the numbers, because a model asked for times and models will miscount, and that the thread's own list of what it cleaned up is a claim, not a measurement.

## What Changes

- **The app records when a task's stage changes.** It already watches each task's state file. It now keeps the start of each stage in its own record of the task's worktree, outside the worktree.
- **A task that closes gets a report,** written once, right after its closing turn and before its folders are removed:
  - the time from the worktree's creation to the close;
  - the clock time per stage, when the app saw the stages from the task's start;
  - the models of the task's threads, as far as the app knows them, and the number of threads;
  - the disk space of the task's folders, when they keep a running total;
  - the thread's answer to the closing message, word for word.
- **The report is a note at the end of the thread,** after the thread's own cleanup answer, and a record in `task-reports.json` for a later archive screen. The note holds only the app's numbers.

## Limits

- **Stage times are clock time and include waiting for the user.** The note says so.
- **A task that was under way before this change has no stage times.** A record that starts more than 15 minutes after the task did is left out, because it would not add up to the task's length. Stage changes while the app is closed are seen at the next change.
- **Models are those of threads the app has loaded.** A worker that was never opened after a restart is not listed.
- **Disk space is known only for tasks whose folders were marked at creation** (macOS on APFS, tasks started after 2026-12-31).
- **No screen yet.** The note shows in the thread, also after it is archived. The archive screen on desktop and phone is a later change.

## Capabilities

### Modified Capabilities

- `task-closing`: a task that closes gets a report.

## Impact

- New: `apps/desktop/contracts/task-report.ts`, `apps/desktop/electron/platform/worktrees/task-reports.ts`.
- Changed: `apps/desktop/electron/platform/worktrees/worktree-tracking.ts` (the stage record), `apps/desktop/electron/application/app-store.ts` (the stage hook and the report), `apps/desktop/electron/workspace/app-store-workspace.ts` and `closing-turn.ts` (the closing step writes the report).
- Tests: `apps/desktop/tests/unit/task-report.spec.ts`, `apps/desktop/tests/core/worktree-cleanup.spec.ts`, `apps/desktop/tests/core/epic-workflow.spec.ts`.
