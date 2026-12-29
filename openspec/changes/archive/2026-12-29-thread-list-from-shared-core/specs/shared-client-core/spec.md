## ADDED Requirements

### Requirement: The thread-list, card and workflow-order rules live in the core

`pi-client-core` SHALL hold the only copy of the rules that build the thread list, choose a row's status mark, find a thread's task and workflow, route a card, and order a workflow's subtasks. The desktop window, the desktop main process and the phone core SHALL call these rules. TypeScript SHALL only collect facts for the core and build its rows from the answer. What the desktop and the phone show SHALL stay as it was before the move. The phone SHALL get no mark that it did not have before.

#### Scenario: The core gives the results that the TypeScript rules gave

- **WHEN** the parity test builds its 200 fixed random states and makes, for each, a digest of the list model, the marks and rolled-up texts of every row, the lookups, cards and card routes of every thread, and the steps, blockers and milestones of every workflow
- **THEN** each digest equals the one stored from the TypeScript rules before they moved
- **AND** a second build from an unchanged state returns the same row objects
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-list-parity.spec.ts`

#### Scenario: The existing rule tests pass

- **WHEN** the existing unit tests of the list, cards, workflow order, notifications and phone projection run
- **THEN** they pass
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts apps/desktop/tests/unit/thread-recency.spec.ts apps/desktop/tests/unit/sub-thread-cards.spec.ts apps/desktop/tests/unit/workflow-cards.spec.ts apps/desktop/tests/unit/workflow-order.spec.ts apps/desktop/tests/unit/workflow-progress.spec.ts apps/desktop/tests/unit/workflow-plan.spec.ts apps/desktop/tests/unit/workflow-questions.spec.ts apps/desktop/tests/unit/workflow-scheduler.spec.ts apps/desktop/tests/unit/phone-projection.spec.ts apps/desktop/tests/unit/thread-notifier.spec.ts apps/desktop/tests/unit/archive-family.spec.ts apps/desktop/tests/unit/lead-decision-settings.spec.ts apps/desktop/tests/unit/stage-title.spec.ts`

#### Scenario: Both surfaces run the same list cases

- **WHEN** the shared suite runs on the phone core and on the window core
- **THEN** both run and pass `suite_a_row_shows_the_first_mark_that_applies`, `suite_a_task_member_has_no_row_of_its_own` and `suite_waiting_and_running_rows_count_as_active`
- **Verified by:** `node scripts/check-client-core-suite.mjs`

#### Scenario: The phone shows the same rows, marks and pills as before

- **WHEN** the existing phone core tests for rows and marks, pills, folded projects and archiving run
- **THEN** they pass
- **Verified by:** `cargo test --locked -p pi-remote-core --test mirror --test task_threads --test project_header --test archive`

#### Scenario: The real window draws the same rows, cards and pills

- **WHEN** seven existing Core lane tests run in the built app: a capped date section and the folder order, a running child, a waiting child, a merge-ready lead, a workflow row's running subtasks, one row per task, and a worker's card answered from its pill
- **THEN** they pass
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-recency.spec.ts apps/desktop/tests/core/sidebar-child-activity.spec.ts apps/desktop/tests/core/task-pills.spec.ts -g "caps a long Last 7 Days|parent shows the running spinner|a waiting child marks its parent|a merge-ready lead shows|names its running subtasks|only the lead's row shows|question card is answerable from its pill"`

### Requirement: The thread list stays cheap on every state push

One build of the list SHALL make at most one list call to the core, and none when no list fact changed. The facts for one thread SHALL take at most 320 bytes on average. The number of core objects built for single lookups SHALL not grow with the number of threads.

#### Scenario: A push of 1,000 threads costs one core call or none

- **WHEN** the cost test builds the list of a state with 1,000 threads, 500 child links and 40 workflows, then builds it again after a push that only changes one thread's run state, then again after a push that changes one thread's title
- **THEN** the first build makes one list call with at most 320,000 bytes of facts
- **AND** the second build makes no list call, and only the changed thread's row and the rows above it are new objects
- **AND** the third build makes one list call
- **AND** one phone projection of the same state builds at most 4 lookup objects
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-list-cost.spec.ts`

### Requirement: The guard keeps the moved list rules in the core

The owner guard SHALL cover the TypeScript files that the thread-list, card and workflow-order rules came from. It SHALL fail when a moved function decides by itself again, when the decision count of one of these files differs from `scripts/client-core-ratchet.json`, or when the phone core has its own copy of a moved rule.

#### Scenario: The guard fails when a moved rule comes back

- **WHEN** the guard runs on each of these fixtures: `thread-groups.ts` with one more `if`; `threadIndicator` with a body that does not call the core; `mirror.rs` that defines `quiet_indicator` again; and then on the real repository
- **THEN** each of the three fixtures fails with an error that names the file and says new client logic belongs in the core
- **AND** the run on the real repository passes
- **Verified by:** `node --test --test-name-pattern="thread list rules" scripts/check-client-core-owner.test.mjs`
