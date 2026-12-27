## MODIFIED Requirements

### Requirement: The head is told to update, then to merge only the tested commit

The head SHALL be the first green task of a lane in join order (the lifecycle readiness rule), and only the head SHALL be updated against the base. A task whose checks passed is green also when it conflicts with its base, so it can be the head. A head that lacks the base tip SHALL go to updating, and its lead SHALL get one update message, which SHALL say to run no local checks because CI on the pushed commit is the check. A waiting task SHALL get no update message. A head that holds it SHALL go to checks for that commit. When every check passed, the head SHALL go to merging, and its lead SHALL get one message to confirm the base tip and merge with `--match-head-commit`. The queue SHALL never merge or edit code.

#### Scenario: Two tasks in one lane merge one after the other, and the second updates once

- **WHEN** A (PR #21) and B (PR #22) of acme/widgets into jk are in the queue in that order, both green, the base tip is "b1" and neither branch holds it, and the owner runs a pass after each of these changes of the fake `gh`: none; A's head becomes "a2", which holds "b1"; every check of "a2" passed; A's pull request is MERGED and the base tip becomes "b2"; B's head becomes "b3", which holds "b2"; every check of "b3" passed; B's pull request is MERGED
- **THEN** A's lead got exactly two messages: first one that contains "at the head of the merge queue" and "merge origin/jk into the branch", then one that contains "git ls-remote origin refs/heads/jk", "b1" and "gh pr merge 21 --merge --match-head-commit a2"
- **AND** B's lead got no message before the pass that saw A merged; in that pass B became the head at step updating and got the update message; and B's lead got exactly two messages in all, the second containing "b2" and "gh pr merge 22 --merge --match-head-commit b3"
- **AND** the commands the owner ran contain no `pr merge`, no `push` and no `git` command
- **AND** after the last pass the queue has no lane
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "two tasks in one lane merge one after the other, and the second updates once"`

#### Scenario: A head that conflicts with its base is updated at the head

- **WHEN** A (PR #21) of acme/widgets into jk is alone in the queue, open, with every check passed and `mergeable` CONFLICTING, the base tip is "b1" and its branch does not hold it, and the owner runs one pass
- **THEN** A is the head at step updating, and its lead got exactly one message, which contains "at the head of the merge queue", "merge origin/jk into the branch", "never rebase, never force-push" and "Run no local checks: CI on the pushed commit is the check."
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a head that conflicts with its base is updated at the head"`

#### Scenario: A conflicting task behind the head keeps its place and is not asked to update

- **WHEN** A (PR #21) and B (PR #22) of acme/widgets into jk are in the queue in that order, B has every check passed and `mergeable` CONFLICTING, neither branch holds the base tip, and the owner runs a pass, then A's pull request is MERGED, the base tip moves and the owner runs a pass
- **THEN** after the first pass A is the head at updating, B is waiting at position 2 of 2 with the step text "Waiting for its turn", and B's lead got no message
- **AND** after the second pass B is the head at updating and its lead got exactly one message, which contains "merge origin/jk into the branch"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a conflicting task behind the head keeps its place and is not asked to update"`
