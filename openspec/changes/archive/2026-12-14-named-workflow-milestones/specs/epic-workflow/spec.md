## ADDED Requirements

### Requirement: The plan names each step as a milestone

`propose_epic_plan` SHALL take `milestones`: one name per step, in step order. It SHALL refuse, with no card and nothing stored, a plan whose names are missing, empty, or not one per step, and the refusal SHALL list each step's subtask IDs. Its description SHALL say to name each milestone by its outcome, not by a step number or task IDs. The plan card SHALL list each name with its subtask IDs. Approved names SHALL be stored and survive a restart.

#### Scenario: Milestone names that do not fit the steps are refused

- **WHEN** the tool runs with a fake Backlog.md list where TASK-1 has the subtasks TASK-1.1 (Done), TASK-1.2 and TASK-1.3, a fake card, and the edge "TASK-1.3 waits on TASK-1.2", once each with: no `milestones`; `milestones` ["Base"]; `milestones` ["Base", " "]; and `milestones` ["Base", "Next", "Extra"]
- **THEN** each reply contains "Step 1: TASK-1.1, TASK-1.2", "Step 2: TASK-1.3" and "No plan was stored", no card is shown, and nothing is stored
- **AND** the tool's description contains "outcome", and the description of its `milestones` parameter contains "outcome" and "task IDs"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "milestone names that do not fit the steps are refused"`

#### Scenario: Milestone names show on the plan card and the board, also after a restart

- **WHEN** in the desktop app the epic TASK-1 has the subtasks TASK-1.1 (Done), TASK-1.2 and TASK-1.3, the scripted model calls `propose_epic_plan` with the edge "TASK-1.3 waits on TASK-1.2" and `milestones` ["Shared base", "Second layer"], and the user confirms the card
- **THEN** the card "Run TASK-1 as a workflow?" contains "Shared base: TASK-1.1, TASK-1.2" and "Second layer: TASK-1.3"
- **AND** the app state's workflow has `milestones` ["Shared base", "Second layer"]; the Step 1 toggle contains "Shared base" and not "Step 1"; the Step 2 toggle contains "Second layer" and not "Step 2"; the two `workflow-step-marker` elements read "1" and "2"
- **AND** after the app is closed and launched again and the user selects the workflow thread, the Step 1 toggle contains "Shared base" and the Step 2 toggle contains "Second layer"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "milestone names show on the plan card and the board, also after a restart"`

### Requirement: Plan changes keep milestone names on the right subtasks

`update_epic_plan` SHALL take `milestones`, the full new list, checked against the steps after the change. A call with only `milestones` SHALL rename. Without new names, stored names SHALL be kept only if every step keeps the same subtasks; otherwise the change SHALL be refused with no card, saying to give milestones again and listing the new steps. The card SHALL list the names to be saved. Saving SHALL check the names again.

#### Scenario: Milestone names in plan changes

- **WHEN** a workflow of TASK-1 is stored without milestone names, with TASK-1.1 merged, TASK-1.2 failed, TASK-1.3 waiting on TASK-1.2 and TASK-1.4 waiting on TASK-1.2; and `update_epic_plan` is called in its thread, the user confirming every card, in this order: (1) with only `milestones` ["Base", "Features"]; (2) with `satisfied` TASK-1.2; (3) with `drop` TASK-1.4; (4) with the edges "TASK-1.3 waits on TASK-1.2" and "TASK-1.4 waits on TASK-1.3" and `milestones` ["Base", "Features"]; (5) with the same edges and `milestones` ["Base", "Core", "Extras"]
- **THEN** call 1's card contains "Base: TASK-1.1, TASK-1.2" and "Features: TASK-1.3, TASK-1.4", and afterwards the saved workflow has `milestones` ["Base", "Features"] and the same nodes as before
- **AND** after call 2 the saved workflow has TASK-1.2 merged and still has `milestones` ["Base", "Features"]
- **AND** call 3's reply contains "give milestones again" and "Step 2: TASK-1.3"; call 4's reply contains "Step 3: TASK-1.4"; neither shows a card, and neither changes the saved workflow
- **AND** after call 5 the saved workflow has `milestones` ["Base", "Core", "Extras"] and TASK-1.4 waits on TASK-1.3
- **AND** a change with `drop` TASK-1.4, no milestones and `seen` matching the saved statuses, saved directly through the workflow owner's `changeWorkflow`, returns `saved` false with a reason that contains "give milestones again", and the saved workflow does not change
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "milestone names in plan changes"`

#### Scenario: A step without a milestone name falls back to its number

- **WHEN** `milestoneName` gets the names ["Base", "Features"] with the step indexes 0 and 1, and no names with the step index 1
- **THEN** it returns "Base", "Features" and "Step 2"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-order.spec.ts -g "a step without a milestone name falls back to its number"`

## MODIFIED Requirements

### Requirement: The board groups subtasks into steps by dependency order

The board SHALL group subtasks into numbered steps: Step 1 waits on nothing, any other subtask sits one step after the latest step it waits on. Rows SHALL go in ordinal order. A line SHALL join each step marker to the next. Each step header SHALL be an `aria-expanded` button with the milestone name (else "Step <N>"), "<K> of <M> done", a progress bar, and "after <IDs>" for blockers shared by 2+ waiting rows. The marker SHALL show N, or a check when fully merged, and then start collapsed.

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
