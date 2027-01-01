## ADDED Requirements

### Requirement: A fixed task takes a free head

When a lane is not paused, has no head and has no green waiting task, its first fixed task in join order SHALL become the head at once, also while its checks run. This is the one case in which a fixing task takes part in the lane's order. A fixed task is a fixing task with a new commit, as "A new commit makes an ejected task fixed" says.

#### Scenario: A fix takes the free head before its own checks end

- **WHEN** an ejected task gets a new commit without the latest base, its checks still run, and no other task is ready
- **THEN** the task becomes the head at updating in the next pass, and its lead gets one update message

#### Scenario: A fix that holds the latest base keeps its running checks

- **WHEN** the new commit already holds the base tip and no other task is ready
- **THEN** the task becomes the head at checks for that commit, with no message to its lead and no re-run

#### Scenario: A current head stays when a fix is pushed

- **WHEN** a task gets fixed while another task is the head
- **THEN** the other task stays the head and the fixed task stays fixing

#### Scenario: A ready task goes before a fix

- **WHEN** the head is free, one task is fixed and a waiting task is green
- **THEN** the green task becomes the head and the fixed task stays fixing

#### Scenario: A fix goes before a waiting task that is not ready

- **WHEN** the head is free, one task is fixed and no waiting task is green
- **THEN** the fixed task becomes the head

#### Scenario: The first of several fixed tasks takes the head

- **WHEN** the head is free, several tasks are fixed and no waiting task is green
- **THEN** the fixed task that is first in join order becomes the head

### Requirement: A new commit makes an ejected task fixed

A fixing task SHALL count as fixed when its pull request is open and not a draft, its head commit differs from the saved commit that failed, and no required check of it failed. After an eject for the update with the base, GitHub SHALL also report the branch mergeable. Without a saved failed commit, a fixing task SHALL only rejoin at the back when it is green.

#### Scenario: An ejected task without a new commit does not take the head

- **WHEN** the head is free and the head commit of a fixing task is still the one that failed
- **THEN** the task stays fixing and its lead gets no message

#### Scenario: A new commit with a failed required check does not take the head

- **WHEN** the head is free and a required check of a fixing task's new commit failed
- **THEN** the task stays fixing and its lead gets no message

#### Scenario: An update that still conflicts does not take the head

- **WHEN** the head is free and a task ejected for its update with the base has a new commit that still conflicts
- **THEN** the task stays fixing and its lead gets no message

#### Scenario: A fix that fails at the head needs another commit

- **WHEN** a fixed task took the free head and its new commit fails there
- **THEN** the task is ejected once and stays fixing until it gets another new commit

#### Scenario: A fix does not take the head of a paused lane

- **WHEN** a task gets fixed after its third eject in a row paused the lane
- **THEN** the task stays fixing until the user resumes the lane, and then takes the free head

#### Scenario: A restart between the eject and the fix keeps the rule

- **WHEN** the app restarts after an eject, and the fix is pushed after that
- **THEN** the task stays fixing until the push and then takes the free head

### Requirement: The eject message says how the task comes back

The eject message SHALL say that the task goes back to the end of the queue when it is ready, and to the head as soon as a new commit is pushed when no other task is ready. For an update with the base, it SHALL say that the commit must have no conflicts. For every other eject, it SHALL ask for one worker to push the complete fix in one push.

#### Scenario: The message after failed checks asks for one complete push

- **WHEN** a task is ejected for failed checks
- **THEN** its message names both ways back and asks for one worker to push the complete fix in one push

#### Scenario: The message after a failed update asks for a commit without conflicts

- **WHEN** a task is ejected for its update with the base
- **THEN** its message names both ways back and says that the new commit must have no conflicts

## MODIFIED Requirements

### Requirement: The head is told to update, then to merge only the tested commit

The head SHALL be a lane's first green task in join order, else its first fixed task, else its first waiting task whose branch lacks the base tip. A head that lacks the base tip SHALL go to updating, and its lead alone SHALL get one update message. A head that holds it SHALL go to checks, and to merging when every required check passed. Its lead SHALL then get one message to confirm the base tip and merge with `--match-head-commit`. The queue SHALL never merge or edit code.

#### Scenario: Two tasks in one lane merge one after the other, and the second updates once

- **WHEN** A (PR #21) and B (PR #22) of acme/widgets into jk are in the queue in that order, both green, the base tip is "b1" and neither branch holds it, and the owner runs a pass after each of these changes of the fake `gh`: none; A's head becomes "a2", which holds "b1"; every check of "a2" passed; A's pull request is MERGED and the base tip becomes "b2"; B's head becomes "b3", which holds "b2"; every check of "b3" passed; B's pull request is MERGED
- **THEN** A's lead got exactly two messages: first one that contains "at the head of the merge queue" and "merge origin/jk into the branch", then one that contains "git ls-remote origin refs/heads/jk", "b1" and "gh pr merge 21 --merge --match-head-commit a2"
- **AND** B's lead got no message before the pass that saw A merged; in that pass B became the head at step updating and got the update message; and B's lead got exactly two messages in all, the second containing "b2" and "gh pr merge 22 --merge --match-head-commit b3"
- **AND** the commands the owner ran contain no `pr merge`, no `push` and no `git` command
- **AND** after the last pass the queue has no lane

#### Scenario: A head that conflicts with its base is updated at the head

- **WHEN** A (PR #21) of acme/widgets into jk is alone in the queue, open, with every check passed and `mergeable` CONFLICTING, the base tip is "b1" and its branch does not hold it, and the owner runs one pass
- **THEN** A is the head at step updating, and its lead got exactly one message, which contains "at the head of the merge queue", "merge origin/jk into the branch", "never rebase, never force-push" and "Run no local checks: CI on the pushed commit is the check."

#### Scenario: A conflicting task behind the head keeps its place and is not asked to update

- **WHEN** A (PR #21) and B (PR #22) of acme/widgets into jk are in the queue in that order, B has every check passed and `mergeable` CONFLICTING, neither branch holds the base tip, and the owner runs a pass, then A's pull request is MERGED, the base tip moves and the owner runs a pass
- **THEN** after the first pass A is the head at updating, B is waiting at position 2 of 2 with the step text "Waiting for its turn", and B's lead got no message
- **AND** after the second pass B is the head at updating and its lead got exactly one message, which contains "merge origin/jk into the branch"

#### Scenario: A task with red checks that is behind its base is updated when no green task waits

- **WHEN** B (PR #22) and A (PR #21) of acme/widgets into jk are in the queue in that order, the base tip is "b1", B has the failed checks "lint" and "unit" and its branch holds "b1", A has the failed check "pnpm check" and one passed check and its branch does not hold "b1", and the owner runs a pass after each of these changes of the fake `gh`: none; A's head becomes "a2", which holds "b1", with one check in progress; every check of "a2" passed
- **THEN** after the first pass B is fixing with the step text "Fixing CI", and B's lead got one message that contains "lint, unit"
- **AND** after the first pass A is the head at step updating, its lead got exactly one message, which contains "merge origin/jk into the branch", and no check was re-run
- **AND** after the second pass A is at step checks with the step text "Waiting for CI - 0 of 1 checks done" and the status line "Approved for merge - waiting for CI, 0 of 1 checks done", and after the third pass A is at merging

#### Scenario: A green task goes before a red task that is behind its base

- **WHEN** A (PR #21, the failed check "pnpm check") and B (PR #22, every check passed) of acme/widgets into jk are in the queue in that order, neither branch holds the base tip, and the owner runs one pass
- **THEN** B is the head at step updating, A is waiting with the step text "Checks failing: pnpm check", and A's lead got no message
