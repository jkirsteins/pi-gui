# Spec Delta

## MODIFIED Requirements

### Requirement: Only lifecycle tasks are tracked

The app SHALL track a folder only when it is a linked git worktree (its `.git` is a file) that has lifecycle task state. The app SHALL look up a tracked folder only while it has at least one unarchived thread. Every thread in a folder that is not tracked SHALL report its pull requests as unknown, and the app SHALL run no `gh` command for it.

#### Scenario: Only task worktrees are tracked

- **WHEN** the tracked folders are worked out for a primary checkout that has task state, a linked worktree without it, a linked worktree with it whose threads are all archived, and a linked worktree with it that has one unarchived thread, and the owner is then asked for the pull requests of each folder
- **THEN** only the last two worktrees are tracked, only the last one is looked up, and the primary checkout and the worktree without state report unknown without any `gh` command having run for them
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/pull-request-owner.spec.ts --grep "only task worktrees are tracked"`
