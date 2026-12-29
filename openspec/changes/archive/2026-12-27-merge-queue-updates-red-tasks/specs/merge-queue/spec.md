## MODIFIED Requirements

### Requirement: The head is told to update, then to merge only the tested commit

The head SHALL be the first green task of a lane in join order (the lifecycle readiness rule). When no waiting task of the lane is green, the head SHALL be the first waiting task in join order whose branch does not hold the base tip: its checks do not pass, and only the update shows whether they pass with the base as it is now. A waiting task that is not green and holds the base tip SHALL NOT become the head. Only the head SHALL be updated against the base. A task whose checks passed is green also when it conflicts with its base, so it can be the head. A head that lacks the base tip SHALL go to updating, and its lead SHALL get one update message, which SHALL say to run no local checks because CI on the pushed commit is the check. A waiting task SHALL get no update message. A head that holds it SHALL go to checks for that commit. When every check passed, the head SHALL go to merging, and its lead SHALL get one message to confirm the base tip and merge with `--match-head-commit`. The queue SHALL never merge or edit code.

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

#### Scenario: A task with red checks that is behind its base is updated when no green task waits

- **WHEN** B (PR #22) and A (PR #21) of acme/widgets into jk are in the queue in that order, the base tip is "b1", B has the failed checks "lint" and "unit" and its branch holds "b1", A has the failed check "pnpm check" and one passed check and its branch does not hold "b1", and the owner runs a pass after each of these changes of the fake `gh`: none; A's head becomes "a2", which holds "b1", with one check in progress; every check of "a2" passed
- **THEN** after the first pass B is waiting, not the head, with the step text "Checks failing: lint, unit" and the status line "Approved for merge - 1 of 2 in queue, failing: lint, unit", and B's lead got no message
- **AND** after the first pass A is the head at step updating, its lead got exactly one message, which contains "merge origin/jk into the branch", and no check was re-run
- **AND** after the second pass A is at step checks with the step text "Waiting for CI - 0 of 1 checks done" and the status line "Approved for merge - waiting for CI, 0 of 1 checks done", and after the third pass A is at merging
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a task with red checks that is behind its base is updated when no green task waits"`

#### Scenario: A green task goes before a red task that is behind its base

- **WHEN** A (PR #21, the failed check "pnpm check") and B (PR #22, every check passed) of acme/widgets into jk are in the queue in that order, neither branch holds the base tip, and the owner runs one pass
- **THEN** B is the head at step updating, A is waiting with the step text "Checks failing: pnpm check", and A's lead got no message
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a green task goes before a red task that is behind its base"`

### Requirement: A push or a base move at the head starts its checks again

While the head is at checks or merging, a new head commit that holds the base tip SHALL restart checks for that commit. A base tip that its branch does not hold SHALL send it back to updating with one update message that says the base moved. A waiting task that is not green SHALL keep its place, and a green task behind it SHALL become the head before it.

#### Scenario: A new push or a base move resets the head, and a red waiting task keeps its place

- **WHEN** the lane acme/widgets into jk holds A (the head, at merging for commit "a2" with base tip "b1"), B (waiting, one check in progress) and C (waiting, green), and the owner runs a pass after each of these changes of the fake `gh`: A's head becomes "a3", which holds "b1", with one check in progress; every check of "a3" passed; the base tip becomes "b2", which "a3" does not hold; A's pull request is MERGED
- **THEN** after the first pass A is at step checks for "a3" and its lead got no message
- **AND** after the second pass A is at merging and its lead got one message that contains "--match-head-commit a3"
- **AND** after the third pass A is at updating and its lead got one more message, which contains "The base branch moved" and "Do not merge"
- **AND** after the last pass C is the head and its lead got the update message, B is waiting at position 1 of 2 with the step text "Checks running - 0 of 1 done" and the status line "Approved for merge - 1 of 2 in queue, checks running, 0 of 1 done", and B's lead got no message
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a new push or a base move resets the head, and a red waiting task keeps its place"`

## ADDED Requirements

### Requirement: A task's row says what its checks are doing

In every pass the queue SHALL record, for each task whose pull request it could read, the checks of the head commit: how many GitHub lists, how many ended (passed or not) and the names of the failed ones. The record SHALL be saved with the queue.

The step text of a waiting task that is not green SHALL be "Checks failing: <names joined with ", ">", followed by " - <ended> of <all> done" while a check has not ended; or, with no failed check, "Checks running - <ended> of <all> done"; or "Waiting for its checks to pass" when no checks are recorded. Its status line SHALL end with ", failing: <names>", ", checks running, <ended> of <all> done" or ", checks not passing" in the same three cases. The step text of a head at checks SHALL be "Waiting for CI - <ended> of <all> checks done" and its status line "Approved for merge - waiting for CI, <ended> of <all> checks done"; with no checks recorded they SHALL be "Waiting for CI" and "Approved for merge - waiting for CI". A head whose failed checks were re-run SHALL keep "Re-running failed checks".

#### Scenario: The last seen checks of a task survive a restart, and malformed ones do not load

- **WHEN** a `merge-queue.json` is written with A (PR #21 of acme/widgets into jk, waiting, not green) whose recorded checks are 4 in all, 3 ended and the failed check "pnpm check", then read; the same file is written again with A's ended count set to -1; and an owner starts from the first file
- **THEN** the read file holds the same recorded checks, the second write is refused with an error that names "merge-queue.json", and the owner shows A with the step text "Checks failing: pnpm check - 3 of 4 done" and the status line "Approved for merge - 1 of 1 in queue, failing: pnpm check"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "the last seen checks of a task survive a restart, and malformed ones do not load"`
