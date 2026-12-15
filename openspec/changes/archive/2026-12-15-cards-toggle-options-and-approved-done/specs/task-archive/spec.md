## MODIFIED Requirements

### Requirement: Accepting archives the whole task

When the user picks "Done and archive" on a Done card, or "Merge and archive" on the merge card, the app SHALL archive the lead thread and every thread it started once the lead's run that applied Done ends, with the same result as the sidebar's Archive: the threads keep their history, leave the open list, and the window showing the lead shows the New thread screen. No archived thread SHALL be left running or with an open question.

#### Scenario: Archive task

- **WHEN** the desktop app opens a task worktree at stage monitor with the real lifecycle plugin, a scripted model and a fake `gh` first on `PATH` that reports the branch's pull request #21 as MERGED; the lead has started a worker thread; the scripted model calls `set_stage` with `stage: "done"` and a summary; and the user ticks "Done and archive" on the card "PR #21 merged. Mark <task> done?" and clicks Send
- **THEN** the lead and the worker are both archived, the window's active view is the New thread screen, neither thread is running, and no thread has an open question
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/archive-finished-task.spec.ts -g "done and archive archives the lead and its workers and shows New thread"`

## REMOVED Requirements

### Requirement: A finished task offers to be archived

**Reason**: The card "Task done. Archive this thread?" was a second question at the end of every task. Its choice moves into the merge card ("Merge and archive", "Merge, keep open") and the Done card ("Done and archive", "Done, keep open"), so a task end asks at most one card.

**Migration**: A task already at done when this change ships gets no card. The user archives it from the sidebar. The `archiveOffer` field of old task states is ignored. `plugins/lifecycle/src/archive-offer.ts`, `plugins/lifecycle/test/archive-offer.test.ts` and the tests "a finished task's lead offers to archive the task" and "a closed task's lead offers to archive the task" are deleted.

### Requirement: The archive offer is made only where it applies

**Reason**: The archive card is removed (see "A finished task offers to be archived"). Epic workflow leads still get no archive choice: their Done card offers only "Mark done", and the workflow archives them (epic-workflow).

**Migration**: None. The rule tests in `plugins/lifecycle/test/archive-offer.test.ts` are deleted.

### Requirement: Keep open is remembered, dismiss is not

**Reason**: With no archive card there is nothing to show again. "Done, keep open" and "Merge, keep open" archive nothing, and no later card asks again (task-stages, "Done needs the user's approval").

**Migration**: The tests "keep open is remembered and the card is not shown again" and "dismissing the archive card offers it again after the next reply" are deleted.
