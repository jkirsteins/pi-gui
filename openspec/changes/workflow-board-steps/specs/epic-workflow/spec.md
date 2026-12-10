## MODIFIED Requirements

### Requirement: The workflow board shows each subtask's state

The board SHALL show one row per subtask: a status icon, backlog ID, title and status text. The text SHALL be "Done" (merged), "Failed", "Needs you" (lead has an open card or question), "Running", "Ready - queued" (not started, every dependency merged), or "Waiting on <IDs>" naming only direct unmerged blockers not named in its step header ("Waiting" when none remain). Rows and icons SHALL carry the status. Clicking a started subtask's row SHALL open its lead thread.

#### Scenario: Board statuses

- **WHEN** the workflow from "Leads start in their own worktrees and nest under the workflow" is shown; then TASK-1.2's lead gets an open question; then the question is answered, TASK-1.2's lead state becomes stage done with outcome closed, and the runner runs; then the user clicks the TASK-1.2 row
- **THEN** the rows first read TASK-1.2 "Running" and TASK-1.3 "Waiting on TASK-1.2"; then TASK-1.2 reads "Needs you"; then TASK-1.2 reads "Failed" and TASK-1.3 still reads "Waiting on TASK-1.2" and has no lead; then TASK-1.2's lead thread is the selected thread
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "board statuses"`

## ADDED Requirements

### Requirement: The board groups subtasks into steps by dependency order

The board SHALL group subtasks into numbered steps. A subtask SHALL be in Step 1 if it waits on nothing, else in the step after the latest step of what it waits on. Rows in a step SHALL be in ordinal order. A line SHALL join each step marker to the next. Each step header SHALL be a button with `aria-expanded` showing "Step <N>", "<K> of <M> done", a progress bar, and "after <IDs>" for blockers shared by 2+ waiting rows. A fully merged step SHALL show a check in its marker and start collapsed.

#### Scenario: Step, blocker and relation logic

- **WHEN** the order functions get these subtasks (ID, ordinal, waits on, status): TASK-1, 1, none, merged; TASK-2, 5, TASK-1, running; TASK-3, 3, TASK-1 and TASK-2, waiting; TASK-4, 4, TASK-2 and TASK-3, waiting; TASK-5, 2, TASK-1, waiting; TASK-6, 6, TASK-2, waiting; TASK-7, 7, TASK-6, merged; TASK-8, 8, TASK-6 and TASK-7, waiting
- **THEN** `workflowSteps` returns the IDs [[TASK-1], [TASK-5, TASK-2], [TASK-3, TASK-6], [TASK-4, TASK-7], [TASK-8]]
- **AND** `directBlockers` returns [TASK-2] for TASK-3, [TASK-3] for TASK-4, [TASK-6] for TASK-8 and [] for TASK-5
- **AND** `isQueued` is true for TASK-5 and false for TASK-2, TASK-3 and TASK-1
- **AND** `sharedBlockers` returns [TASK-2] for the third step and [] for the fourth step
- **AND** `relatedTasks("TASK-3")` returns upstream {TASK-1, TASK-2} and downstream {TASK-4}
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-order.spec.ts -g "step, blocker and relation logic"`

#### Scenario: Invalid stored graphs do not throw

- **WHEN** the order functions get these stored subtasks (ID, ordinal, waits on, status): TASK-1, 1, TASK-9 (not a subtask), waiting; TASK-2, 2, TASK-3, waiting; TASK-3, 3, TASK-2, waiting
- **THEN** `workflowSteps` returns the IDs [[TASK-1, TASK-3], [TASK-2]] without throwing
- **AND** `directBlockers` returns [TASK-9] for TASK-1, [TASK-3] for TASK-2 and [TASK-2] for TASK-3, and `isQueued` is false for all three
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-order.spec.ts -g "invalid stored graphs do not throw"`

#### Scenario: Step toggles belong to one workflow

- **WHEN** in the project from "Board steps" two Local threads started from New thread each run TASK-1 as a workflow, the user opens the first workflow thread and collapses its Step 2, then opens the second workflow thread from the sidebar
- **THEN** the first workflow's Step 2 toggle had `aria-expanded="false"`, and the second workflow's Step 2 toggle has `aria-expanded="true"` and its Step 1 toggle has `aria-expanded="false"`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "step toggles belong to one workflow"`

#### Scenario: Board steps

- **WHEN** in the desktop app the epic TASK-1 has subtasks TASK-1.1 (Done), TASK-1.2, TASK-1.3, TASK-1.4, TASK-1.5 and TASK-1.6 in that ordinal order, the scripted model proposes concurrency 1 with the edges TASK-1.2 and TASK-1.4 wait on TASK-1.1, TASK-1.3 and TASK-1.6 wait on TASK-1.2, and TASK-1.5 waits on TASK-1.2 and TASK-1.3, the user starts a Local thread from New thread with the prompt "Run TASK-1 as a workflow", the user confirms, and TASK-1.2's lead has started
- **THEN** the board has four `workflow-step` elements; Step 1 has `data-complete="true"`, its toggle has `aria-expanded="false"` and reads "1 of 1 done", and no TASK-1.1 row is shown
- **AND** Step 1's `workflow-step-marker` holds a visible check icon (`data-icon="check"`) and no number; the markers of Steps 2 to 4 read "2", "3" and "4" and hold no check icon
- **AND** Steps 1 to 3 each hold one visible `workflow-step-line` and Step 4 holds none; Step 1's line has `data-complete="true"` and Step 2's has `data-complete="false"`
- **AND** each step toggle holds exactly one `progressbar` role element with `aria-valuemax` equal to the step's subtask count and `aria-valuenow` equal to its merged count: 1/1, 0/2, 0/2, 0/1
- **AND** Step 3's toggle reads "after TASK-1.2" and "0 of 2 done"; no other toggle contains "after"
- **AND** the rows read TASK-1.2 "Running", TASK-1.4 "Ready - queued", TASK-1.3 "Waiting", TASK-1.6 "Waiting" and TASK-1.5 "Waiting on TASK-1.3", and each row has `data-status` running, queued, waiting, waiting and waiting
- **AND** every listed row's `workflow-status` text is visible
- **AND** each of these rows holds exactly one visible `workflow-status-icon` whose `data-icon` equals the row's `data-status`, placed before the row's visible `workflow-status` text
- **AND** after the user clicks the Step 1 toggle, it has `aria-expanded="true"`, the TASK-1.1 row reads "Done" and holds a visible `workflow-status-icon` with `data-icon="done"`
- **AND** after Step 1 is expanded, the rows of Steps 1 to 4 are [TASK-1.1], [TASK-1.2, TASK-1.4], [TASK-1.3, TASK-1.6] and [TASK-1.5]
- **AND** with the board 260 px wide, Step 3's "after TASK-1.2" hint is visible inside its toggle, and the toggle ends above the TASK-1.3 row
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "board steps"`

### Requirement: The board summarises progress and calls out what needs the user

The board SHALL show a summary: "<merged> of <total> done" with a progress bar, "<n> needs you", "<n> running" and "<n> failed" when n is not zero, and "<r> of <concurrency> slots in use" (r counts running subtasks). It SHALL show a banner entry "<ID> failed - <title>" per failed subtask and "<ID> needs you - <title>" per needs-you subtask. Clicking an entry SHALL open that subtask's lead thread.

#### Scenario: Board summary and attention banner

- **WHEN** the workflow from "Board steps", in a Local thread started from New thread, is shown; then TASK-1.2's lead gets an open question; then the user clicks the banner entry for TASK-1.2 and goes back to the workflow thread; then TASK-1.2's lead state becomes stage done with outcome closed and the runner runs
- **THEN** the summary first reads "1 of 6 done", "1 running" and "1 of 1 slots in use", contains neither "needs you" nor "failed", and no banner entry is shown
- **AND** the summary holds one `progressbar` role element with `aria-valuenow="1"` and `aria-valuemax="6"`
- **AND** then the summary reads "1 needs you" and not "running", and the only banner entry reads "TASK-1.2 needs you - Second"; the TASK-1.2 row has `data-status="needs-you"` and a visible `workflow-status-icon` with `data-icon="needs-you"`
- **AND** the click makes TASK-1.2's lead thread the selected thread
- **AND** finally the summary reads "1 failed", and the only banner entry reads "TASK-1.2 failed - Second"; the TASK-1.2 row has `data-status="failed"` and a visible `workflow-status-icon` with `data-icon="failed"`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "board summary and attention banner"`

### Requirement: Hover or focus shows a subtask's related rows

While the pointer is over a row or a row has keyboard focus, every shown row SHALL carry `data-relation`: `self` for that row, `upstream` for a subtask it waits on directly or transitively, `downstream` for a subtask that waits on it directly or transitively, and `other` for the rest. The `other` rows SHALL be dimmed. When no row is hovered or focused, no row SHALL carry `data-relation`.

#### Scenario: Board highlights related rows

- **WHEN** the workflow from "Board steps" is shown; then the pointer moves over the TASK-1.3 row; then the pointer moves to the board heading; then the user focuses the Step 4 toggle and presses Tab; then the pointer moves over the TASK-1.3 row and then to the board heading
- **THEN** first TASK-1.3 has `data-relation="self"`, TASK-1.2 has `upstream`, TASK-1.5 has `downstream`, and TASK-1.4 and TASK-1.6 have `other`; the computed `opacity` of TASK-1.4 and TASK-1.6 becomes below 0.6 (polled, so a transition may finish), and that of TASK-1.3, TASK-1.2 and TASK-1.5 is "1"
- **AND** then no row has `data-relation`, and the computed `opacity` of TASK-1.4 and TASK-1.6 becomes "1" (polled)
- **AND** the Tab moves keyboard focus to the TASK-1.5 row
- **AND** then TASK-1.5 has `self`, TASK-1.2 and TASK-1.3 have `upstream`, and TASK-1.4 and TASK-1.6 have `other`; the computed `opacity` of TASK-1.4 and TASK-1.6 becomes below 0.6 (polled), and that of TASK-1.5, TASK-1.2 and TASK-1.3 is "1"
- **AND** finally TASK-1.5 still has keyboard focus and `data-relation="self"`, and TASK-1.4 and TASK-1.6 have `other`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "board highlights related rows"`

#### Scenario: Highlight clears when its row's step collapses

- **WHEN** the workflow from "Board steps" is shown; the user focuses the Step 2 toggle, presses Tab and moves the pointer over the TASK-1.2 row; then TASK-1.2, TASK-1.3 and TASK-1.4 merge one after another, so Step 2 is complete and collapses; then the pointer moves to the board heading; then the user clicks the Step 2 toggle
- **THEN** the TASK-1.2 row first has keyboard focus and `data-relation="self"`
- **AND** after the collapse and the pointer move, no TASK-1.2 row is shown, no row has `data-relation`, and the board has no `data-highlighting`
- **AND** after the click, Step 2 has `aria-expanded="true"`, the TASK-1.2 row is shown, and no row has `data-relation`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "highlight clears when its row's step collapses"`
