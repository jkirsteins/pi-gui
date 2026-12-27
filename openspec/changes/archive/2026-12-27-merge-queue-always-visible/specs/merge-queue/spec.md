## MODIFIED Requirements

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
- **THEN** before any answer the sidebar's Merge queue row reads "Empty", is collapsed and shows no lane; after the answers and with the row opened, the sidebar has exactly one section named "Merge queue", placed above the first project folder, whose summary reads "2 merging, 1 waiting", with two lane groups in this order: "acme/widgets into jk" with the rows of A then B, and "acme/tools into jk" with the row of C
- **AND** the widgets group's activity mark has `data-activity="active"`; in the section A's row shows "Updating the branch", B's row shows "Waiting for its turn", and C's row comes to show "Merging"
- **AND** no section row contains a stage tag in square brackets; collapsed again, the section keeps its summary and shows no lane
- **AND** in the project folders each of the three thread rows shows the pill "Queued" and no text "Approved for merge"; A's queue mark reads "Head" with the accessible name "Approved for merge - updating with base" and holds an icon, B's reads "2" with "Approved for merge - 2 of 2 in queue", and C's reads "Head" with "Approved for merge - merging"
- **AND** A's thread shows a merge queue status that contains "acme/widgets into jk", "Approved for merge - updating with base", "Head", a time matching `\d+ min` and a "Leave queue" button; B's thread shows one that contains "Approved for merge - 2 of 2 in queue" and not "Head"
- **AND** A's transcript has one message from pi-gui that contains "at the head of the merge queue", C's has one that contains "--match-head-commit", and B's has none
- **AND** a click on B's row in the section opens B's thread, and after the user switches the sidebar grouping to time the section and the queue marks are still shown
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/merge-queue.spec.ts -g "the thread and the sidebar show each task's place in the queue"`

### Requirement: The sidebar has one Merge queue section for all projects

The sidebar SHALL always show one "Merge queue" row above the project folders in every grouping, also when the queue is empty. The row SHALL show a one-line summary and SHALL be collapsed until the user opens it; the open state is not saved. The summary SHALL read "Empty", or "Empty - last merge <ago>" when a merge is recorded, for a queue with no lane; else the parts that are not zero, in this order and joined with ", ": "Lane paused" or "<n> lanes paused", "<n> merging" (tasks at the head), "<n> waiting" and "<n> fixing". It SHALL be marked for attention when a lane is paused or a task is being fixed. Open, the row SHALL show the lanes and then "Recently merged". Each lane SHALL be a group named "<repository> into <base>" with an activity mark (`active` with a head, `waiting` without one, `paused`), one row per task in lane order, then its fixing tasks, each with the task's title without its stage tag and backlog id, the backlog id when there is one, the step text and "Leave queue". A row click SHALL open its thread. A paused lane SHALL show its pause text and "Resume". A "Recently merged" row SHALL show the title, the backlog id when there is one, "#<pull request>", the time of the merge and "<time> in queue"; a click SHALL open its thread only while that thread exists.

#### Scenario: Leave queue and Resume work from the thread and the sidebar

- **WHEN** the set-up of "The thread and the sidebar show each task's place in the queue" also starts with a saved `merge-queue.json` that holds a paused lane "acme/old into jk" with no tasks and one merged record (pull request #270, "Shared client core", TASK-473.17, 23 seconds in the queue, of a thread that no longer exists), and after the three merge card answers the user clicks "Leave queue" in B's thread status, then "Leave queue" in C's section row, then "Resume" in the "acme/old into jk" group
- **THEN** at start the collapsed row's summary reads "Lane paused" and is marked for attention, and no lane shows; with the row opened, "Recently merged" has one row that contains "Shared client core", "TASK-473.17", "#270" and "23 s in queue", and a click on it changes no selection because its thread is gone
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

## ADDED Requirements

### Requirement: The queue keeps its last 10 merges

Whenever the queue drops a task because its pull request is merged, also one that was merged by hand while it waited, it SHALL record the merge: the lead thread, the task's title as its thread row shows it, the backlog id when there is one, the repository, the base, the pull request, when it joined and when the queue saw it merged. It SHALL keep the newest 10, newest first, and publish them with the lanes.

#### Scenario: A merged task joins the recently merged list

- **WHEN** A (PR #21 of acme/widgets into jk) joins at T0 and is the head, the fake `gh` reports it MERGED, and the owner runs a pass 23 seconds after T0
- **THEN** the owner publishes no lane and one merged record with the pull request 21, the title "Task A", `joinedAt` T0 and `mergedAt` T0 plus 23 seconds, and the saved file holds the same record
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a merged task joins the recently merged list"`

#### Scenario: A task merged by hand while it waits is listed, and the list keeps the newest 10

- **WHEN** B waits behind a head and the fake `gh` reports B MERGED; and, in another run, 11 tasks (pull requests 101 to 111) join and merge one after the other
- **THEN** after the pass B is gone from the queue and the list holds pull request 22
- **AND** in the other run the list holds the pull requests 111 down to 102, in that order
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a task merged by hand while it waits is listed|the recently merged list keeps the newest 10"`
