## MODIFIED Requirements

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
