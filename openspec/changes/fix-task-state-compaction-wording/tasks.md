## 1. Reword the scenario

- [ ] 1.1 Run `git fetch origin jk && git merge origin/jk` before the pull request is open. Never rebase. Then run `pnpm install` once in the worktree. The overflow check needs the `pi` CLI from `node_modules`.
- [ ] 1.2 Run both commands under "Scenario checks". They must pass with no code or test change.
- [ ] 1.3 Run `openspec validate fix-task-state-compaction-wording --strict`. Commit this change folder, push, and open a draft pull request with `--base jk`.

The new text reaches `openspec/specs/task-state/spec.md` when the change is archived. After that, the only change in that file must be the reworded step.

## Scenario checks

### task-state

#### Task state is sent only when the conversation does not hold the current one

- Unchanged Task state sends nothing, and a conversation without it gets it again: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-task-state-message.test.ts "Task state is sent again only when the conversation does not hold the current one"`
- An overflow retry gets the current Task state again: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-task-state-overflow.test.ts "an overflow retry gets the current Task state again"`
