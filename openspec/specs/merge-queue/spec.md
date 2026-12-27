# merge-queue Specification

## Purpose

A local merge queue in the desktop app. It merges approved tasks one at a time per repository and base branch, so each task updates its branch, runs CI and fixes conflicts once instead of again after every other merge.

## Requirements

### Requirement: A merge approval joins its lane at the back

When a lead's lifecycle plugin reports a merge approval, the queue SHALL add the task to the lane of its pull request's repository and base branch, at the back. A task already in the queue SHALL keep its place. Each lane SHALL have at most one head, and lanes SHALL work at the same time. In one pass each head SHALL make at most one step.

#### Scenario: Joins go to the back of their lane, and lanes work in parallel

- **WHEN** the queue owner, with a fake host and a fake `gh` that reports every pull request open, not a draft, mergeable, with every check passed and a head commit that holds its base tip, gets joins in this order: A (PR #21 of acme/widgets into jk), B (PR #22 of acme/widgets into jk), C (PR #23 of acme/widgets into main), D (PR #24 of acme/tools into jk), and A again; and then runs one pass
- **THEN** it has exactly three lanes: "acme/widgets into jk" with A then B, "acme/widgets into main" with C, and "acme/tools into jk" with D
- **AND** after the pass A, C and D are each the head of their lane at step checks, and B is waiting at position 2 of 2 with the step text "Waiting for its turn"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "joins go to the back of their lane, and lanes work in parallel"`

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

### Requirement: Failed checks are re-run once, then the head is ejected to fixing

When a check of the head's tested commit fails, the queue SHALL re-run that commit's failed GitHub Actions runs once with `gh run rerun <run> --failed`, and the old failed jobs SHALL count as pending. When a new job fails, a failed check has no run to re-run, or the re-run request fails, the queue SHALL eject the head to fixing CI: it stays approved, its lead gets one message naming the failed checks, and one eject notice is raised. The lane SHALL go on in the same pass.

#### Scenario: Failed checks are re-run once, then the head is ejected to fixing and the next task starts

- **WHEN** the lane acme/widgets into jk holds A (the head, at checks for commit "a2") and B (waiting, green), the fake `gh` reports the check run "lint" of "a2" failed with the details URL `https://github.com/acme/widgets/actions/runs/555/job/1`, and the owner runs a pass; then the fake still reports that same failed job and the owner runs a pass; then the fake reports "lint" in progress and the owner runs a pass; then it reports "lint" failed with the details URL `https://github.com/acme/widgets/actions/runs/555/job/2` and the owner runs a pass
- **AND** a second lane acme/tools into jk holds D (the head, at checks for commit "d2") whose only failed check is a commit status "deploy" in state FAILURE, and the owner runs one pass
- **AND** a third lane acme/site into jk holds E (the head, at checks for commit "e2") whose check run "test" failed with the details URL `https://github.com/acme/site/actions/runs/777/job/1`, the fake `gh` fails `gh run rerun 777`, and the owner runs one pass
- **THEN** after A's first pass the owner had run `gh run rerun 555 --failed --repo acme/widgets` exactly once, A is still the head and its step text is "Re-running failed checks"
- **AND** after A's second pass A is still the head at checks, no eject notice was raised and A's lead got no message
- **AND** after A's last pass A is fixing with no position and the step text "Fixing CI"; A's lead got one message that contains "lint", "a2", "stays approved" and "Do not merge"; no command ran in A's lead; one eject notice was raised for A's thread; B is the head; the lane's eject count is 1; and the rerun command was run only once in all
- **AND** after D's pass D is fixing, no rerun command names the acme/tools repository, and D's message contains "deploy"
- **AND** after E's pass E is fixing CI, the owner ran `gh run rerun 777` exactly once, and E's message contains "test" and "re-run refused"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "failed checks are re-run once, then the head is ejected to fixing and the next task starts"`

### Requirement: Time limits eject a stuck head

The queue SHALL eject a head that stays at updating for 30 minutes (to fixing the update with base), at checks for 60 minutes (to fixing CI), or at merging for 30 minutes (to fixing the merge), counted from the start of the step. A rerun or a new tested commit SHALL start the checks step again. An empty check list SHALL count as pending until the checks step has run for 2 minutes, and as passed after that.

#### Scenario: A head that passes a time limit is ejected

- **WHEN** with a fake clock three lanes have heads at updating (never up to date), at checks (one check always in progress) and at merging (never merged), and a fourth lane has a head at checks whose head commit holds the base tip and has no checks at all, and the owner runs a pass at 1 minute, 2 minutes, 29 minutes, 30 minutes and 60 minutes after each step started
- **THEN** the fourth head is still at checks after the 1-minute pass and at merging after the 2-minute pass
- **AND** no head is ejected after the 29-minute pass
- **AND** after the 30-minute pass the updating head is fixing with the step text "Fixing the update with base" and a message that contains "30 minutes", and the merging head is fixing with the step text "Fixing the merge" and a message that contains "30 minutes"
- **AND** the checks head is ejected only after the 60-minute pass, to the step text "Fixing CI", with a message that contains "60 minutes"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a head that passes a time limit is ejected"`

### Requirement: An ejected task rejoins at the back when its pull request is ready again

A fixing task SHALL stay in the queue, approved, outside the lane's order. When its pull request is green again, the queue SHALL put it at the back of its lane as a waiting task, with no message to its lead and no new approval from the user. A task ejected because its update with the base took too long SHALL count as green again only when its checks passed and GitHub reports its branch mergeable, so it does not go back to the head while it still conflicts. Its eject message SHALL say to finish the update the queue asked for, with no local checks.

#### Scenario: A fixing task rejoins at the back by itself

- **WHEN** the lane acme/widgets into jk holds B (the head, at updating) and C (waiting, green), and A is fixing CI; the owner runs a pass while A's pull request has a failing check; then A's checks all pass and the owner runs a pass
- **THEN** after the first pass A is still fixing with no position
- **AND** after the second pass A is waiting at position 3 of 3 with the step text "Waiting for its turn", after C, and A's lead got no message in either pass
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a fixing task rejoins at the back by itself"`

#### Scenario: A head ejected for its update rejoins only when its branch no longer conflicts

- **WHEN** A (PR #21) of acme/widgets into jk is alone in the queue with every check passed and `mergeable` CONFLICTING, its branch does not hold the base tip "b1", and the owner runs a pass, a pass 30 minutes later, three more passes one minute apart, and then one pass after A's head becomes "a2", which holds "b1", with `mergeable` MERGEABLE
- **THEN** after the first pass A is at updating and its update message contains "you finish this update outside the lane's order"
- **AND** after the second pass A is fixing with the step text "Fixing the update with base", and its eject message contains "It stays approved for merge", "finish the update the queue asked for", "merge origin/jk into the branch", "Run no local checks" and "when the branch no longer conflicts with jk and its checks pass", and does not contain "fix the cause"
- **AND** after the three further passes A is still fixing, its lead got two messages in all, and one eject notice was raised
- **AND** after the last pass A is the head at step checks and its lead got no further message
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a head ejected for its update rejoins only when its branch no longer conflicts"`

### Requirement: A lane pauses after 3 ejects in a row

A lane SHALL count its ejects since its last merge. At 3 the lane SHALL pause: it picks no head and stays listed with the text "Paused after 3 ejects in a row" until the user resumes it. A fixing task that is green again SHALL rejoin a paused lane as waiting, not as its head. Resume SHALL clear the pause and the count. A merge SHALL set the count to 0.

#### Scenario: Three ejects in a row pause the lane until it is resumed

- **WHEN** a lane holds A, B, C, D, E and F, all green, and in turn A is ejected, B is merged, and C, D and E are each ejected with a failing check that stays failing, with a pass after each; then the owner runs one more pass; then the lane is resumed and the owner runs a pass
- **THEN** after B merged the lane's eject count is 0
- **AND** after E is ejected and after the extra pass the lane is paused, shows "Paused after 3 ejects in a row", has no head, and F is waiting and its lead got no message
- **AND** after the resume pass the lane is not paused, its eject count is 0, and F is the head
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "three ejects in a row pause the lane until it is resumed"`

### Requirement: A task leaves the queue when it is removed, finished or archived

A task, waiting, at the head or fixing, SHALL leave the queue when the user removes it, its pull request is merged or closed, its task state is not at monitor or records no merge approval for its pull request, or its thread is archived. A merged head SHALL count as a merge even when its task left monitor. Only a removed task's lead SHALL get the leave command, `/lifecycle-merge-queue-left removed`, which clears its approval. A head that leaves SHALL let the next head start in the same pass.

#### Scenario: Each way out removes the task and the lane goes on

- **WHEN** the lane acme/widgets into jk holds A (the head, at updating), B, C, D and G (waiting, green), and E and F (fixing), and the lane acme/tools into jk, with eject count 2, holds H (the head, at merging); the user removes A; then the user removes F; then the fake `gh` reports C's pull request CLOSED, D's task state is changed to stage review, G's task state loses its merge approval, E's thread is archived, the fake `gh` reports H's pull request MERGED and H's task state is changed to stage done, and the owner runs a pass
- **THEN** right after A's removal A is not in the queue, the owner ran `/lifecycle-merge-queue-left removed` once in A's lead, and B is the head at updating with one update message
- **AND** after F's removal F is not in the queue and the owner ran `/lifecycle-merge-queue-left removed` once in F's lead
- **AND** after the pass the widgets lane holds only B, still the head, and no command ran in the leads of C, D, E and G
- **AND** H is not in the queue, no command ran in H's lead, and the tools lane's eject count is 0
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "each way out removes the task and the lane goes on"`

### Requirement: The queue survives a restart

The queue SHALL save its lanes, its tasks and its last merges to `merge-queue.json` in the app's data folder after each change and load them at start. Time while the app was closed SHALL NOT count toward a time limit. The last merges are the optional key `merged`; a file without it SHALL load with an empty list, and the file version SHALL stay 1. A file that does not decode SHALL turn the queue off and stay unchanged, and each join SHALL then get the leave command with `off` and a reason that names the file.

#### Scenario: A new owner picks up the saved queue, and a bad file turns the queue off

- **WHEN** an owner with a fake clock holds a lane whose head A is at checks for commit "a2" with its failed runs re-run once, whose second task B is waiting and whose task E is fixing CI, and a second lane that is paused; then a new owner is created on the same data folder 2 hours later and runs a pass while A's checks are still in progress and E's checks still fail
- **THEN** the new owner has the same two lanes, A and B in that order, A at checks for "a2" with its rerun recorded, E fixing CI, the second lane paused, and A was not ejected
- **AND** when `merge-queue.json` holds `{"version":1,"entries":"x"}` and a new owner starts and gets a join for C, the file's bytes are unchanged, the owner has no lane, and it ran `/lifecycle-merge-queue-left off <reason>` in C's lead with a reason that contains "merge-queue.json"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a new owner picks up the saved queue, and a bad file turns the queue off"`

#### Scenario: The recently merged list survives a restart, and a file without it loads

- **WHEN** `merge-queue.json` is written with one merged record and read back, a new owner loads it, and a second file holds only `version`, `entries` and `lanes`
- **THEN** the file read back holds the same record, the new owner publishes that record at start, and the second file loads with an empty merged list
- **AND** a file whose `merged` holds an object without a pull request number fails to load with an error that names `merge-queue.json`, and its bytes are unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "the recently merged list survives a restart, and a file without it loads|a malformed recently merged list fails to load and the file is left alone"`

### Requirement: An approved task's row and thread say it is approved for merge and what it does

While a task is in the queue, its lead's thread row SHALL show the stage pill "Queued" in place of its title's stage, with a queue mark inside it: an icon and the task's place in its lane, "Head" at the head, or "Fixing" (marked for attention) while it is being fixed. The mark's accessible name and tooltip SHALL be the line "Approved for merge - <what>", which the row SHALL NOT show as text. The row SHALL NOT carry the ready mark, because the task waits for the queue, not for the user. Its thread SHALL show the line in its queue status. The phone SHALL get the stage `queued` for such a lead. The texts are in design.md, decision 6, for example "Approved for merge - 2 of 3 in queue", "Approved for merge - updating with base" and "Approved for merge - fixing CI". No other row SHALL show the pill or the mark.

#### Scenario: The approved line names what the task is doing

- **WHEN** the sidebar model is built from a state whose merge queue holds, in the lane "acme/widgets into jk": A (head, updating), B (waiting, green, position 2 of 4), C (waiting, not green, position 3 of 4), D (waiting, green, position 4 of 4), E (fixing CI), F (fixing the update with base) and G (fixing the merge); in three more lanes, one head each: H (checks), I (checks after a rerun) and J (merging); in a paused lane: K (waiting, position 1 of 1); and the state also has A's PR Babysitter thread and a lead L that is not queued
- **THEN** the rows' merge status lines are: A "Approved for merge - updating with base", B "Approved for merge - 2 of 4 in queue", C "Approved for merge - 3 of 4 in queue, checks not passing", D "Approved for merge - 4 of 4 in queue", E "Approved for merge - fixing CI", F "Approved for merge - fixing the update with base", G "Approved for merge - fixing the merge", H "Approved for merge - waiting for CI", I "Approved for merge - re-running failed checks", J "Approved for merge - merging" and K "Approved for merge - 1 of 1 in queue, lane paused"
- **AND** the babysitter's row and L's row have no merge status line
- **AND** the rows' queue marks are: A "Head", B "2", D "4", E "Fixing" marked for attention, and none for L and the babysitter
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue-status.spec.ts -g "the approved line names what the task is doing"`

#### Scenario: A queued lead shows the stage Queued and is not marked ready

- **WHEN** the shown stage is worked out for the title stages "Ready" and "Merge" of a queued task, for "Ready" of a task that is not queued, for "Merged" of a queued task, and for a queued task with a merged pull request; the sidebar model holds a queued lead and a lead that is not queued, both titled "[Ready] ..."; and the phone projection holds the same two leads
- **THEN** the shown stages are "Queued", "Queued", "Ready", "Merged" and "Merged"
- **AND** the queued lead's row indicator is not "ready" and the other lead's is "ready"
- **AND** the phone gets the stage `queued` for the queued lead, with its title without the tag, and `ready` for the other
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/stage-title.spec.ts apps/desktop/tests/unit/merge-queue-status.spec.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "a task in the merge queue shows the stage Queued until it is finished|a queued lead is not marked as ready for the user|a lead in the merge queue is projected with the stage queued"`

### Requirement: The thread shows its place in the queue

A thread whose task is in the queue SHALL show a status above its composer: the lane, the "Approved for merge" text, "Head" when it is the head, the minutes the current step has run, and a "Leave queue" button. The section's step texts are "Waiting for its turn", "Waiting for its checks to pass", "Updating the branch", "Waiting for CI", "Re-running failed checks", "Merging", "Fixing CI", "Fixing the update with base" and "Fixing the merge". Other threads SHALL show no status.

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

### Requirement: The sidebar has one Merge queue section for all projects

The sidebar SHALL always show one "Merge queue" row above the project folders in every grouping, also when the queue is empty. The row SHALL show a summary and SHALL be collapsed until the user opens it; the open state is not saved. The summary text SHALL read "Empty", or "Empty - last merge <ago>" when a merge is recorded, for a queue with no lane; else the parts that are not zero, in this order and joined with ", ": "Lane paused" or "<n> lanes paused", "<n> merging" (tasks at the head), "<n> waiting" and "<n> fixing". The summary SHALL be marked for attention when a lane is paused or a task is being fixed. The shared client core SHALL give the summary its chips: one per count above zero, in the order paused, merging, waiting, fixing. The row SHALL draw the chips as they come (`merge-queue-chip-<kind>`), each an icon and the number with no word: paused and fixing in the warning color, merging in the accent color, waiting muted. With no chip the row SHALL show the summary text. The toggle's accessible name SHALL be "Merge queue, <summary text>". Open, the row SHALL show the lanes and then "Recently merged". Each lane SHALL be a group named "<repository> into <base>" with an activity mark (`active` with a head, `waiting` without one, `paused`), one row per task in lane order, then its fixing tasks, each with the task's title without its stage tag and backlog id, the backlog id when there is one, the step text and "Leave queue". A row click SHALL open its thread. A paused lane SHALL show its pause text and "Resume". A "Recently merged" row SHALL show the title, the backlog id when there is one, "#<pull request>", the time of the merge and "<time> in queue"; a click SHALL open its thread only while the sidebar lists that thread, which includes leads in task worktrees and their workers and excludes archived threads.

#### Scenario: Leave queue and Resume work from the thread and the sidebar

- **WHEN** the set-up of "The thread and the sidebar show each task's place in the queue" also starts with a saved `merge-queue.json` that holds a paused lane "acme/old into jk" with no tasks and one merged record (pull request #270, "Shared client core", TASK-473.17, 23 seconds in the queue, of a thread that no longer exists), and after the three merge card answers the user clicks "Leave queue" in B's thread status, then "Leave queue" in C's section row, then "Resume" in the "acme/old into jk" group
- **THEN** at start the collapsed row's toggle has the accessible name "Merge queue, Lane paused", its summary shows the one chip paused "1" and is marked for attention, and no lane shows; with the row opened, "Recently merged" has one row that contains "Shared client core", "TASK-473.17", "#270" and "23 s in queue", and a click on it changes no selection because its thread is gone
- **AND** before the clicks the old group's activity mark has `data-activity="paused"`, and the group shows "Paused after 3 ejects in a row" and a "Resume" button
- **AND** after the first click B's section row and B's merge status line are gone, B's thread shows no merge queue status, B's task state has no merge approval, and B's transcript has one `merge-queue-left` message that contains "removed"
- **AND** after the second click the "acme/tools into jk" group is gone, and after the Resume click the "acme/old into jk" group is gone
- **AND** the section still shows the "acme/widgets into jk" group with A's row
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/merge-queue.spec.ts -g "leave queue and resume work from the thread and the sidebar"`

#### Scenario: The summary names what is merging, waiting, fixing and paused

- **WHEN** the summary is worked out for: no lane and no merged record; no lane and a record merged 4 hours ago; one lane with a head at checks and two waiting tasks; one lane with only a task fixing CI; one paused lane with two waiting tasks and one fixing; and two paused lanes with one waiting task each
- **THEN** the texts are "Empty", "Empty - last merge 4 h ago", "1 merging, 2 waiting", "1 fixing", "Lane paused, 2 waiting, 1 fixing" and "2 lanes paused, 2 waiting"
- **AND** the summary is marked for attention only in the three cases with a fixing task or a paused lane
- **AND** times read "just now" under a minute, then "<n> min ago", "<n> h ago" and "<n> d ago", and a queued time reads "<n> s", "<n> min" or "<n> h"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue-summary.spec.ts`

#### Scenario: The summary carries its chips, and the window gets them

- **WHEN** the shared client core's `summary` runs over no lane with a record merged 4 hours ago; over three lanes (one active with a head task, two waiting tasks and one fixing task; one paused with a head task; one paused with no task); and over one lane with one fixing and one waiting task; and the window's binding gives the view of a paused lane with one fixing task, and of no lane
- **THEN** with no lane the summary has no chip and its plain text is "Empty - last merge 4 h ago"
- **AND** for the three lanes the chips are paused 2, merging 2, waiting 2 and fixing 1, in that order, and the plain text is empty
- **AND** for the one lane the chips are waiting 1 and fixing 1, in that order
- **AND** the window's view of the paused lane has the summary `{"text":"Lane paused, 1 fixing","attention":true,"chips":[{"kind":"paused","count":1},{"kind":"fixing","count":1}],"emptyText":""}`, and of no lane `{"text":"Empty","attention":false,"chips":[],"emptyText":"Empty"}`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-client-core merge_queue summary_carries_the_counts_its_text_is_built_from && cargo test --locked -p pi-client-wasm --test merge_queue`

### Requirement: The queue keeps its last 10 merges

Whenever the queue drops a task because its pull request is merged, also one that was merged by hand while it waited, it SHALL record the merge: the lead thread, the task's title as its thread row shows it, the backlog id when there is one, the repository, the base, the pull request, when it joined and when the queue saw it merged. It SHALL keep the newest 10, newest first, and publish them with the lanes. A record whose thread is gone SHALL get the title "PR #<number>", and the queue file SHALL NOT be written with a record that would not load.

#### Scenario: A merged task joins the recently merged list

- **WHEN** A (PR #21 of acme/widgets into jk) joins at T0 and is the head, the fake `gh` reports it MERGED, and the owner runs a pass 23 seconds after T0
- **THEN** the owner publishes no lane and one merged record with the pull request 21, the title "Task A", `joinedAt` T0 and `mergedAt` T0 plus 23 seconds, and the saved file holds the same record
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a merged task joins the recently merged list"`

#### Scenario: A task merged by hand while it waits is listed, and the list keeps the newest 10

- **WHEN** B waits behind a head and the fake `gh` reports B MERGED; and, in another run, 11 tasks (pull requests 101 to 111) join and merge one after the other
- **THEN** after the pass B is gone from the queue and the list holds pull request 22
- **AND** in the other run the list holds the pull requests 111 down to 102, in that order
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a task merged by hand while it waits is listed|the recently merged list keeps the newest 10"`

#### Scenario: A merged task whose thread is gone is recorded under its pull request number

- **WHEN** A (PR #21) joins a queue whose host returns an empty thread title, the fake `gh` reports it MERGED and the owner runs a pass, with the real file store; then B joins; and, separately, the file store is asked to write a merged record with an empty title
- **THEN** the merged record's title is "PR #21", the saved file loads again with that record, and B's join is saved
- **AND** the write of the record with the empty title is refused with an error that names `merge-queue.json`, and the file's bytes are unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a merged task whose thread is gone is recorded under its pull request number|the queue file is not written with a record that would not load"`

### Requirement: A task's row says what its checks are doing

In every pass the queue SHALL record, for each task whose pull request it could read, the checks of the head commit: how many GitHub lists, how many ended (passed or not) and the names of the failed ones. The record SHALL be saved with the queue.

The step text of a waiting task that is not green SHALL be "Checks failing: <names joined with ", ">", followed by " - <ended> of <all> done" while a check has not ended; or, with no failed check, "Checks running - <ended> of <all> done"; or "Waiting for its checks to pass" when no checks are recorded. Its status line SHALL end with ", failing: <names>", ", checks running, <ended> of <all> done" or ", checks not passing" in the same three cases. The step text of a head at checks SHALL be "Waiting for CI - <ended> of <all> checks done" and its status line "Approved for merge - waiting for CI, <ended> of <all> checks done"; with no checks recorded they SHALL be "Waiting for CI" and "Approved for merge - waiting for CI". A head whose failed checks were re-run SHALL keep "Re-running failed checks".

#### Scenario: The last seen checks of a task survive a restart, and malformed ones do not load

- **WHEN** a `merge-queue.json` is written with A (PR #21 of acme/widgets into jk, waiting, not green) whose recorded checks are 4 in all, 3 ended and the failed check "pnpm check", then read; the same file is written again with A's ended count set to -1; and an owner starts from the first file
- **THEN** the read file holds the same recorded checks, the second write is refused with an error that names "merge-queue.json", and the owner shows A with the step text "Checks failing: pnpm check - 3 of 4 done" and the status line "Approved for merge - 1 of 1 in queue, failing: pnpm check"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "the last seen checks of a task survive a restart, and malformed ones do not load"`
