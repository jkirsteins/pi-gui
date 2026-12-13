## ADDED Requirements

### Requirement: A helper edits nothing in the worktree

The system SHALL refuse every `edit` and `write` call from a helper thread to a path inside the task worktree, at every stage. The refusal reason SHALL name the helper and say that scratch files go outside the worktree. The system SHALL allow a helper's `edit` and `write` calls to paths outside the worktree.

#### Scenario: Helper edit rules

- **WHEN** a helper thread calls `edit` and `write` on `src/a.ts`, `openspec/changes/x/proposal.md` and `backlog/tasks/t.md` in the worktree, and `write` on a file in a temporary folder outside the worktree, once at stage design and once at stage build
- **THEN** every call inside the worktree is blocked with a reason that contains "helper" and "outside the worktree", and both calls outside the worktree are not blocked
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-helpers.test.ts "a helper thread cannot edit or write inside the worktree but can write outside it"`
