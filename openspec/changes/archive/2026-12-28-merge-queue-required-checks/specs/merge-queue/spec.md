## ADDED Requirements

### Requirement: Only required checks block the merge queue

The queue SHALL judge a pull request only by its required checks (task-stages, Merge readiness rule). An optional check SHALL NOT hold back, re-run or eject a task. A required check that GitHub has not reported SHALL count as pending. With no required check, the checks SHALL count as passed at once. When the required checks cannot be read, no task SHALL pass them. In this capability's scenarios a check is required unless the scenario says otherwise.

#### Scenario: PR #16 merges with a failed optional Vercel status, and not with a required one

- **WHEN** A (PR #16 of acme/widgets into main) joins an empty queue, the base branch requires no check, its head "h16" holds the base tip, `mergeable` is MERGEABLE and its only check is the commit status "Vercel", not required, in state FAILURE with the description "Deployment rate limited — retry in 24 hours."; and the owner runs 2 passes
- **THEN** after the first pass A is the head at step checks, and after the second pass it is at merging and its lead got exactly one message, which contains "gh pr merge 16 --merge --match-head-commit h16"
- **AND** no re-run command ran and no eject notice was raised
- **AND** in a second run of the same set-up with "Vercel" required, A is never at merging in either pass, and its lead got no message that contains "gh pr merge"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "PR #16 merges with a failed optional Vercel status, and not with a required one"`

#### Scenario: Missing or unreadable required checks never pass

- **WHEN** three lanes each hold one task whose branch holds the base tip: A's base requires "build" and "lint" and GitHub reports only "build", passed; B's checks answer comes with a `gh` error exit; C's base requires "build" and GitHub reports no check at all; and the owner runs a pass now, 3 minutes later and 10 minutes later
- **THEN** after each pass none of the three is at merging, B is not the head, no lead got a message, and A's step text is "Checks running - 1 of 2 done"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "missing or unreadable required checks never pass"`

### Requirement: A waiting task that cannot pass by itself is sent to fixing

In each pass, also behind a head and in a paused lane, the queue SHALL send a waiting task whose branch holds the base tip to fixing CI when a required check failed, or when its required checks did not all end for 60 minutes on one head commit. Its lead SHALL get one message that names the checks, and one eject notice SHALL be raised. This SHALL NOT count as an eject of the lane. Time while the app was closed SHALL NOT count.

#### Scenario: A red waiting task is sent to fixing while a green task is the head

- **WHEN** the lane acme/widgets into jk has eject count 1 and holds A (the head, at checks with one check in progress), B, C and D (waiting, each with the failed check "unit" and a branch that holds the base tip) and F (waiting, green), and the owner runs 2 passes
- **THEN** after the first pass B, C and D are fixing with fix `ci`, each of their leads got exactly one message, which contains "left the line of the merge queue", "unit" and "stays approved", and three eject notices were raised
- **AND** A is still the head at checks, F is waiting at position 2 of 2, the lane is not paused and its eject count is 1
- **AND** the second pass sends no further message, and no re-run command ran
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a red waiting task is sent to fixing while a green task is the head"`

#### Scenario: A waiting task whose required check never ends is sent to fixing

- **WHEN** with a fake clock A waits alone, its branch holds the base tip, its base requires "build" and "lint" and GitHub reports only "build", passed; the owner runs a pass at 0, 59 and 60 minutes; and in a second run A's head commit changes at 30 minutes
- **THEN** in the first run A is waiting after the 59-minute pass, and after the 60-minute pass it is fixing with fix `ci` and its lead got one message that contains "lint" and "60 minutes"
- **AND** in the second run A is still waiting after the 60-minute pass
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a waiting task whose required check never ends is sent to fixing"`

### Requirement: The queue shows that a failed check waits for a new run

The queue SHALL read `check-retries.json` in the task's lifecycle folder in each pass for a task that is fixing CI. A record SHALL cover the failed check of its name when its `head` is the pull request's head commit, `retryAt` is a time and `tries` is a whole number below 3. While every failed required check is covered, the row and the thread SHALL say that the task waits to retry them. A file that does not decode SHALL count as no record. A record SHALL NOT make a check pass.

#### Scenario: Only a valid record changes the row

- **WHEN** A is fixing CI with the failed required check "Vercel" on head "a2", and the owner runs a pass with each of these in `check-retries.json`: no file; `{"Vercel":{"head":"a2","retryAt":"2026-12-29T15:29:48Z","tries":0,"reason":"rate limit"}}`; the same with `head` "a1"; the same with `tries` 3; text that is not JSON; and the valid record again while "unit" failed too
- **THEN** the step texts are "Fixing CI", "Waiting to retry Vercel", "Fixing CI", "Fixing CI", "Fixing CI" and "Fixing CI", and with the valid record alone the status line is "Approved for merge - waiting to retry Vercel"
- **AND** A stays fixing in every pass and its lead got no message
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "only a valid retry record changes the row"`

#### Scenario: A queue file from an older version loads

- **WHEN** a `merge-queue.json` written before this change, with a waiting, a head and a fixing task and none of the new keys, is loaded by a new owner that runs a pass; and a file whose task has a new key with a value of the wrong type is loaded
- **THEN** the first file loads with the same tasks and lanes, and version 1 is written back
- **AND** the second is refused with an error that names `merge-queue.json`, and its bytes are unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a queue file from an older version loads"`

### Requirement: An eject that needs only a later re-run does not count

An eject to fixing CI SHALL NOT count toward the pause while the retry record covers every failed required check of the task. When the record comes after the eject, while the task is still fixing, the queue SHALL take that eject off the count once, and SHALL end the pause when the count is below 3. An eject from before a merge or a Resume SHALL NOT be taken off a later count.

#### Scenario: Ejects that need only a later re-run do not pause the lane

- **WHEN** a lane holds A, B, C and D, all green, and in turn A, B and C are the head and are ejected because the required commit status "Vercel" failed, with no retry record; then a valid retry record for "Vercel" appears in A's and B's task folders and the owner runs a pass; then the owner runs one more pass
- **THEN** after C's eject the lane is paused with eject count 3
- **AND** after the next pass the lane is not paused, its eject count is 1 and D is the head; and after the last pass the eject count is still 1
- **AND** in a second run, where A's record is already there when A is ejected, the eject count stays 0; and in a third run, where the user resumes the paused lane before the records appear, the count stays 0
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "ejects that need only a later re-run do not pause the lane"`

## MODIFIED Requirements

### Requirement: The head is told to update, then to merge only the tested commit

The head SHALL be the first green task of a lane in join order, or, when none is green, the first waiting task whose branch lacks the base tip. A head that lacks the base tip SHALL go to updating, and its lead alone SHALL get one update message. A head that holds it SHALL go to checks, and to merging when every required check passed. Its lead SHALL then get one message to confirm the base tip and merge with `--match-head-commit`. The queue SHALL never merge or edit code.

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
- **THEN** after the first pass B is fixing with the step text "Fixing CI", and B's lead got one message that contains "lint, unit"
- **AND** after the first pass A is the head at step updating, its lead got exactly one message, which contains "merge origin/jk into the branch", and no check was re-run
- **AND** after the second pass A is at step checks with the step text "Waiting for CI - 0 of 1 checks done" and the status line "Approved for merge - waiting for CI, 0 of 1 checks done", and after the third pass A is at merging
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a task with red checks that is behind its base is updated when no green task waits"`

#### Scenario: A green task goes before a red task that is behind its base

- **WHEN** A (PR #21, the failed check "pnpm check") and B (PR #22, every check passed) of acme/widgets into jk are in the queue in that order, neither branch holds the base tip, and the owner runs one pass
- **THEN** B is the head at step updating, A is waiting with the step text "Checks failing: pnpm check", and A's lead got no message
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a green task goes before a red task that is behind its base"`

### Requirement: A push or a base move at the head starts its checks again

While the head is at checks or merging, a new head commit that holds the base tip SHALL restart checks for that commit. A base tip that its branch does not hold SHALL send it back to updating with one update message that says the base moved. A waiting task whose checks still run, or whose failed checks ran without the base tip, SHALL keep its place, and a green task behind it SHALL become the head before it.

#### Scenario: A new push or a base move resets the head, and a red waiting task keeps its place

- **WHEN** the lane acme/widgets into jk holds A (the head, at merging for commit "a2" with base tip "b1"), B (waiting, one check in progress) and C (waiting, green), and the owner runs a pass after each of these changes of the fake `gh`: A's head becomes "a3", which holds "b1", with one check in progress; every check of "a3" passed; the base tip becomes "b2", which "a3" does not hold; A's pull request is MERGED
- **THEN** after the first pass A is at step checks for "a3" and its lead got no message
- **AND** after the second pass A is at merging and its lead got one message that contains "--match-head-commit a3"
- **AND** after the third pass A is at updating and its lead got one more message, which contains "The base branch moved" and "Do not merge"
- **AND** after the last pass C is the head and its lead got the update message, B is waiting at position 1 of 2 with the step text "Checks running - 0 of 1 done" and the status line "Approved for merge - 1 of 2 in queue, checks running, 0 of 1 done", and B's lead got no message
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a new push or a base move resets the head, and a red waiting task keeps its place"`

### Requirement: Failed checks are re-run once, then the head is ejected to fixing

When a required check of the head's tested commit fails, the queue SHALL re-run its GitHub Actions run once with `gh run rerun <run> --failed`, and the old failed jobs SHALL count as pending. When a new job fails, a failed check has no run, or the re-run is refused, the queue SHALL eject the head to fixing CI: it stays approved, its lead gets one message that names the checks, and one eject notice is raised. The lane SHALL go on in the same pass.

#### Scenario: Failed checks are re-run once, then the head is ejected to fixing and the next task starts

- **WHEN** the lane acme/widgets into jk holds A (the head, at checks for commit "a2") and B (waiting, green), the fake `gh` reports the check run "lint" of "a2" failed with the details URL `https://github.com/acme/widgets/actions/runs/555/job/1`, and the owner runs a pass; then the fake still reports that same failed job and the owner runs a pass; then the fake reports "lint" in progress and the owner runs a pass; then it reports "lint" failed with the details URL `https://github.com/acme/widgets/actions/runs/555/job/2` and the owner runs a pass
- **AND** a second lane acme/tools into jk holds D (the head, at checks for commit "d2") whose only failed check is a commit status "deploy" in state FAILURE, and the owner runs one pass
- **AND** a third lane acme/site into jk holds E (the head, at checks for commit "e2") whose check run "test" failed with the details URL `https://github.com/acme/site/actions/runs/777/job/1`, the fake `gh` fails `gh run rerun 777`, and the owner runs one pass
- **THEN** after A's first pass the owner had run `gh run rerun 555 --failed --repo acme/widgets` exactly once, A is still the head and its step text is "Re-running failed checks"
- **AND** after A's second pass A is still the head at checks, no eject notice was raised and A's lead got no message
- **AND** after A's last pass A is fixing with no position and the step text "Fixing CI"; A's lead got one message that contains "lint", "a2", "stays approved", "Do not merge" and "fix the cause, or re-run the check when its cause is outside the code"; no command ran in A's lead; one eject notice was raised for A's thread; B is the head; the lane's eject count is 1; and the rerun command was run only once in all
- **AND** after D's pass D is fixing, no rerun command names the acme/tools repository, and D's message contains "deploy"
- **AND** after E's pass E is fixing CI, the owner ran `gh run rerun 777` exactly once, and E's message contains "test" and "re-run refused"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "failed checks are re-run once, then the head is ejected to fixing and the next task starts"`

### Requirement: Time limits eject a stuck head

The queue SHALL eject a head that stays at updating for 30 minutes (to fixing the update with base), at checks for 60 minutes (to fixing CI), or at merging for 30 minutes (to fixing the merge), counted from the start of the step. A rerun or a new tested commit SHALL start the checks step again. When a required check did not end within the 60 minutes, the message SHALL name it, also when GitHub never reported it.

#### Scenario: A head that passes a time limit is ejected

- **WHEN** with a fake clock three lanes have heads at updating (never up to date), at checks (one check always in progress) and at merging (never merged), a fourth lane has a head at checks whose base requires "build" and whose head commit has no checks at all, and a fifth lane has a head at checks whose base requires no check and whose head commit has none, and the owner runs a pass at 1 minute, 29 minutes, 30 minutes and 60 minutes after each step started
- **THEN** the fifth head is at merging after the 1-minute pass
- **AND** no head is ejected after the 29-minute pass, and the fourth head is still at checks after the 30-minute pass
- **AND** after the 30-minute pass the updating head is fixing with the step text "Fixing the update with base" and a message that contains "30 minutes", and the merging head is fixing with the step text "Fixing the merge" and a message that contains "30 minutes"
- **AND** the second lane's head and the fourth head are ejected only after the 60-minute pass, to the step text "Fixing CI", with a message that contains "60 minutes"; the fourth head's message also contains "build"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a head that passes a time limit is ejected"`

### Requirement: A lane pauses after 3 ejects in a row

A lane SHALL count the ejects of its head since its last merge. At 3 the lane SHALL pause: it picks no head and stays listed with the text "Paused after 3 ejects in a row" until the user resumes it or an eject is taken off the count. A fixing task that is green again SHALL rejoin a paused lane as waiting, not as its head. Resume SHALL clear the pause and the count. A merge SHALL set the count to 0.

#### Scenario: Three ejects in a row pause the lane until it is resumed

- **WHEN** a lane holds A, B, C, D, E and F, all green, and in turn A is ejected, B is merged, and C, D and E are each ejected with a failing check that stays failing, with a pass after each; then the owner runs one more pass; then the lane is resumed and the owner runs a pass
- **THEN** after B merged the lane's eject count is 0
- **AND** after E is ejected and after the extra pass the lane is paused, shows "Paused after 3 ejects in a row", has no head, and F is waiting and its lead got no message
- **AND** after the resume pass the lane is not paused, its eject count is 0, and F is the head
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "three ejects in a row pause the lane until it is resumed"`

### Requirement: The thread shows its place in the queue

A queued task's thread SHALL show a status above its composer: the lane, the "Approved for merge" text, "Head" at the head, the minutes the step has run, and "Leave queue". Other threads SHALL show none. The step texts are "Waiting for its turn", "Waiting for its checks to pass", "Updating the branch", "Waiting for CI", "Re-running failed checks", "Merging", "Fixing CI", "Waiting to retry <checks>", "Fixing the update with base" and "Fixing the merge", and the ones that name checks.

#### Scenario: The thread and the sidebar show each task's place in the queue

- **WHEN** in the desktop app with the real lifecycle plugin, a scripted model and a fake `gh` first on `PATH`, project P1 (repository acme/widgets) has task worktrees A and B and project P2 (repository acme/tools) has task worktree C, each with task state at monitor and a ready pull request into jk (A #21, B #22, C #23); A's branch does not hold the base tip, and C's branch holds it; and the user answers the merge card of A, then of B, then of C with "Merge, keep open"
- **THEN** before any answer the sidebar's Merge queue row reads "Empty", is collapsed and shows no lane; after the answers and with the row opened, the sidebar has exactly one section named "Merge queue", placed above the first project folder, whose toggle has the accessible name "Merge queue, 2 merging, 1 waiting" and whose summary shows the chips merging "2" and waiting "1", each with an icon, in two different colors and with no word, with two lane groups in this order: "acme/widgets into jk" with the rows of A then B, and "acme/tools into jk" with the row of C
- **AND** the widgets group's activity mark has `data-activity="active"`; in the section A's row shows "Updating the branch", B's row shows "Waiting for its turn", and C's row comes to show "Merging"
- **AND** no section row contains a stage tag in square brackets; collapsed again, the section keeps its summary and shows no lane
- **AND** in the project folders each of the three thread rows shows the pill "Queued" and no text "Approved for merge"; A's queue mark reads "Head" with the accessible name "Approved for merge - updating with base" and holds an icon, B's reads "2" with "Approved for merge - 2 of 2 in queue", and C's reads "Head" with "Approved for merge - merging"
- **AND** A's thread shows a merge queue status that contains "acme/widgets into jk", "Approved for merge - updating with base", "Head", a time matching `\d+ min` and a "Leave queue" button; B's thread shows one that contains "Approved for merge - 2 of 2 in queue" and not "Head"
- **AND** A's transcript has one message from pi-gui that contains "at the head of the merge queue", C's has one that contains "--match-head-commit", and B's has none
- **AND** a click on B's row in the section opens B's thread, and after the user switches the sidebar grouping to time the section and the queue marks are still shown
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/merge-queue.spec.ts -g "the thread and the sidebar show each task's place in the queue"`

#### Scenario: A task that waits to retry a check says so in the sidebar and the thread

- **WHEN** in the desktop app with the real lifecycle plugin, a scripted model and a fake `gh` first on `PATH`, task A (PR #21 of acme/widgets into jk) is approved for merge, its branch holds the base tip and its required commit status "Vercel" failed; and then the test writes a valid retry record for "Vercel" into A's task folder
- **THEN** before the record A's section row shows "Fixing CI", and A's transcript has one message from pi-gui that contains "left the line of the merge queue" and "Vercel"
- **AND** after the record A's section row shows "Waiting to retry Vercel", and A's thread status contains "Approved for merge - waiting to retry Vercel" and not "fixing CI"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/merge-queue.spec.ts -g "a task that waits to retry a check says so in the sidebar and the thread"`

### Requirement: A task's row says what its checks are doing

In every pass the queue SHALL record, for each task whose pull request it could read, the required checks of the head commit: how many there are, with the ones GitHub has not reported, how many ended (passed or not) and the names of the failed ones. The record SHALL be saved with the queue. The step text and the status line of a waiting task that is not green, and of a head at checks, SHALL be made from it.

#### Scenario: The last seen checks of a task survive a restart, and malformed ones do not load

- **WHEN** a `merge-queue.json` is written with A (PR #21 of acme/widgets into jk, waiting, not green) whose recorded checks are 4 in all, 3 ended and the failed check "pnpm check", then read; the same file is written again with A's ended count set to -1; and an owner starts from the first file
- **THEN** the read file holds the same recorded checks, the second write is refused with an error that names "merge-queue.json", and the owner shows A with the step text "Checks failing: pnpm check - 3 of 4 done" and the status line "Approved for merge - 1 of 1 in queue, failing: pnpm check"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "the last seen checks of a task survive a restart, and malformed ones do not load"`

#### Scenario: The texts name the recorded checks

- **WHEN** the views are built for a waiting task that is not green (position 1 of 1) with the records 4 checks, 4 ended, "lint" and "unit" failed; the same with 3 ended; 4 checks, 1 ended, none failed; and no checks; and for a head at checks with 4 checks, 1 ended; with no checks; and with 4 checks, 1 ended after a re-run
- **THEN** the step texts are "Checks failing: lint, unit", "Checks failing: lint, unit - 3 of 4 done", "Checks running - 1 of 4 done", "Waiting for its checks to pass", "Waiting for CI - 1 of 4 checks done", "Waiting for CI" and "Re-running failed checks"
- **AND** the status lines are "Approved for merge - " followed by "1 of 1 in queue, failing: lint, unit" for the first two, then "1 of 1 in queue, checks running, 1 of 4 done", "1 of 1 in queue, checks not passing", "waiting for CI, 1 of 4 checks done", "waiting for CI" and "re-running failed checks"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue-status.spec.ts -g "the texts name the recorded checks"`
