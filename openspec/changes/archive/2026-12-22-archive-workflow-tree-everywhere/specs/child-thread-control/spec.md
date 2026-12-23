## ADDED Requirements

### Requirement: The archive tool archives a workflow child with its whole tree

When `archive_child_threads` archives a direct child that is an epic workflow thread, it SHALL also archive the workflow's unarchived subtask leads and their unarchived descendants, through the idle archive. If any of them is busy, the tool SHALL archive none of them and SHALL skip the workflow thread with a reason that names the busy thread.

#### Scenario: An idle workflow child is archived with its leads and their workers

- **WHEN** a parent calls `archive_child_threads` for its idle direct child F, and F runs a workflow with an idle lead L1 that has an idle designer D1, an idle lead L2 with no workers, and an already archived lead L3
- **THEN** the result lists F as archived, the idle archive writes go to D1, L1, L2 and F in that order, L3 gets no write, the owned worktrees of D1, L1, L2 and F are retired, and the scheduled tasks of D1, L1, L2 and F are deleted
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "an idle workflow child is archived with its leads and their workers"`

#### Scenario: A workflow child with a busy thread in its tree is skipped whole

- **WHEN** a parent calls `archive_child_threads` for its idle direct child F, and F runs a workflow with an idle lead L1 whose designer "Designer: Add a page" is running
- **THEN** F is skipped with the reason `Subtask thread "Designer: Add a page" is running or has queued messages; nothing in the workflow was archived.`, and no archive is written for F, L1 or the designer
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "a workflow child with a busy thread in its tree is skipped whole"`
