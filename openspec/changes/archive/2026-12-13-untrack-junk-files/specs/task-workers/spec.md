# Spec Delta

## MODIFIED Requirements

### Requirement: The worker record survives restarts and compaction

The worker record SHALL be kept in the lifecycle's task folder in the task worktree, outside git, and SHALL be read from that file on every check, so it holds after the app restarts or the lead's context is compacted.

#### Scenario: Record read back after a restart

- **WHEN** a thread records an implementer, and a fresh plugin instance (a restarted app) is loaded in the same worktree and calls `create_child_thread` with an implementer brief
- **THEN** the call is blocked with the implementer recorded before the restart
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "the worker record is read back after a restart"`

#### Scenario: Record file round-trips and is kept out of git

- **WHEN** a worker record is written and read back in a task worktree
- **THEN** the same roles and ids are returned, and `git status` in the worktree does not list the file
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/workers.test.ts "the worker record round-trips and stays out of git"`
