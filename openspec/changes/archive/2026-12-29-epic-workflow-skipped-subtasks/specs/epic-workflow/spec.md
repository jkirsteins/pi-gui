## ADDED Requirements

### Requirement: The workflow thread skips a subtask as a plan change

`update_epic_plan` SHALL take `skip`, a list of subtask IDs to leave out of this run. Only a waiting or failed subtask SHALL be skipped. A skip SHALL follow the approval rules of every other plan change. A skipped subtask SHALL stay in the workflow with status skipped, keep its lead and its dependencies, and lose its error. pi-gui SHALL NOT change its backlog task or its lead thread. A refused, declined or out of date change SHALL change nothing.

#### Scenario: An approved skip is saved

- **WHEN** a workflow of TASK-1 has TASK-1.2 failed with a lead and an error, TASK-1.4 waiting on TASK-1.2, TASK-1.5 waiting on TASK-1.4, and TASK-1.6 waiting; and `update_epic_plan` is called with skip TASK-1.2 and TASK-1.6, and the user confirms
- **THEN** exactly one card was shown, and it contains "Skip: TASK-1.2, TASK-1.6."
- **AND** the saved workflow has TASK-1.2 skipped with its lead kept and no error, and TASK-1.6 skipped
- **AND** every other subtask is unchanged, and TASK-1.4 still waits on TASK-1.2
- **AND** the description of `update_epic_plan` names skipping a waiting or failed subtask
- **WHEN** the same call, with `lead_decisions.design`, is made over the same first workflow in a thread that decides its plan changes
- **THEN** no card is shown, the same workflow is saved, and the saved decision entry contains "Skip: TASK-1.2, TASK-1.6."
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "an approved skip is saved"`

#### Scenario: Skips that are refused, declined or out of date change nothing

- **WHEN** `update_epic_plan` is called with skip for a running subtask; for a merged subtask; for an ID that is not in the workflow; for a failed subtask that is also in satisfied; and for a waiting subtask that is also in drop
- **THEN** each reply names the subtask and the reason, no card is shown, and the workflow is unchanged
- **WHEN** a valid skip is declined; and another valid skip is confirmed after the subtask's status changed while the card was open
- **THEN** neither skip is saved
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "skips that are refused, declined or out of date change nothing"`

#### Scenario: A skipped subtask stays skipped over later runs and its dependents start

- **WHEN** TASK-1.2 is failed with a lead whose task state is at done with outcome closed, and TASK-1.3 waits on TASK-1.2; a skip of TASK-1.2 is saved through the workflow owner's `changeWorkflow`; the runner runs; the lead's task state changes to outcome completed; and a new runner over the saved workflow runs
- **THEN** after each run TASK-1.2 is saved skipped with the same lead, and TASK-1.3 has a lead
- **AND** TASK-1.2's lead was not archived, and the workflow thread got no message about TASK-1.2
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a skipped subtask stays skipped over later runs and its dependents start"`

### Requirement: A skipped subtask shows as skipped, not as done or failed

A skipped subtask's board row SHALL read "Skipped" with its own status icon. It SHALL count as neither merged nor failed, and SHALL get no banner entry. The board summary SHALL show "<n> skipped" and the sidebar subtitle SHALL end with " - <n> skipped" when n is above zero. A step SHALL be complete when each of its subtasks is merged or skipped. A subtask SHALL NOT read as blocked by, or waiting on, a skipped one.

#### Scenario: A skipped subtask is settled but neither done nor failed

- **WHEN** the board and progress functions get a workflow with TASK-1.1 merged, TASK-1.2 skipped, TASK-1.3 failed, TASK-1.4 waiting on TASK-1.2, and TASK-1.5 waiting on TASK-1.2 and TASK-1.4
- **THEN** the counts are total 5, merged 1, failed 1, skipped 1, needs you 0 and running 0, and the progress text is "1 of 5 merged - 1 failed - 1 skipped"
- **AND** TASK-1.2 reads "Skipped", TASK-1.4 reads "Ready - queued", and TASK-1.5 waits on TASK-1.4 only
- **AND** the only attention entry is TASK-1.3
- **AND** step 1 is not complete; when TASK-1.3 is skipped too, step 1 is complete with 1 done
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-progress.spec.ts -g "a skipped subtask is settled but neither done nor failed"`

#### Scenario: A skipped subtask shows on the board

- **WHEN** in the app TASK-1.1 is merged, TASK-1.2's lead closed its task so its row reads "Failed", and TASK-1.3 waits on TASK-1.2; and the workflow thread calls `update_epic_plan` with skip TASK-1.2 and the user confirms the card
- **THEN** `workflow-summary` contains "1 of 3 done" and "1 skipped" and no "failed", and no banner entry is shown
- **AND** step 1 shows a check; after the user expands it, the TASK-1.2 row reads "Skipped", has `data-status="skipped"`, and has a visible `workflow-status-icon` with `data-icon="skipped"`
- **AND** TASK-1.3 gets a lead
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a skipped subtask shows on the board"`

#### Scenario: A skipped subtask reaches the phone as a waiting row that reads Skipped

- **WHEN** the open workflow thread's board is projected for the phone with one merged and one skipped subtask
- **THEN** the skipped subtask's row has kind `waiting` and label "Skipped", and the board has `merged` 1 and `failed` 0
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "a skipped subtask reaches the phone as a waiting row that reads Skipped"`

### Requirement: The workflow thread is told that it can skip a subtask

The message about a failed subtask and the workflow agent's instructions SHALL name `skip` as an option next to counting the subtask as done. When the user decides plan changes, both SHALL say to ask with `ask_user` first.

#### Scenario: The workflow thread is told that it can skip a subtask

- **WHEN** the runner saves a subtask as failed because its lead closed it, once in a thread where the user decides plan changes and once in a thread that decides them itself; and the workflow agent's instructions are built for the first thread
- **THEN** both messages contain "satisfied" and "skip"; the first contains "ask_user" and the second does not
- **AND** the instructions have one line that contains "skip", "update_epic_plan" and "ask_user"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "the workflow thread is told that it can skip a subtask"`

## MODIFIED Requirements

### Requirement: Plain code decides when a subtask starts

Pure functions SHALL decide starts and results. A subtask SHALL start only when it has no lead, every dependency is merged or skipped, and the workflow thread is not archived. At most `concurrency` subtasks SHALL run, in ordinal order. A lead at done is merged, or failed when its outcome is closed. A lead that cannot start is failed. A saved merged or skipped result SHALL never change. A saved failed one SHALL become merged when its lead is at done and not closed. Results SHALL be saved.

#### Scenario: Start and wait decisions

- **WHEN** the start function is given: a subtask whose dependency is running; a subtask whose dependency is merged; a subtask whose dependency failed; a subtask whose dependency is skipped; a subtask whose dependency was done in Backlog.md before the run; four startable subtasks with concurrency 3 and one subtask already running; and a startable subtask in a workflow whose thread is archived
- **THEN** it starts, in order: none; that subtask; none; that subtask; that subtask; the two startable subtasks with the lowest ordinals; none
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-scheduler.spec.ts -g "start and wait decisions"`

#### Scenario: A subtask's result comes from its lead's task state

- **WHEN** the result function is given, for a subtask saved as running: a lead task state at stage monitor, at stage done with no outcome, at stage done with outcome closed, and at stage done with outcome completed; for a subtask saved as merged: no task state, and a task state at stage done with outcome closed; for a subtask saved as failed: a task state at stage done with outcome completed, a task state at stage done with no outcome, a task state at stage discuss, and no task state; for a subtask saved as skipped: no task state, a task state at stage done with outcome closed, and a task state at stage done with outcome completed
- **THEN** the results are, in order: running, merged, failed, merged, merged, merged, merged, merged, failed, failed, skipped, skipped, skipped
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-scheduler.spec.ts -g "a subtask's result comes from its lead's task state"`

#### Scenario: A completed subtask counts as merged, also in a record saved before

- **WHEN** the runner runs once over a workflow with concurrency 3 in which TASK-1.2 is saved running and its lead's task state is at done with outcome completed and reason "already on the base", TASK-1.3 is saved failed with a lead whose task state is at done with outcome completed, TASK-1.4 waits on TASK-1.2, and TASK-1.5 waits on TASK-1.3
- **THEN** TASK-1.2 and TASK-1.3 are saved merged, TASK-1.4 and TASK-1.5 each have a lead, and the workflow thread got exactly two messages
- **AND** one message contains "TASK-1.2", "without a merge", "already on the base" and "TASK-1.4"; the other contains "TASK-1.3", "without a merge" and "TASK-1.5"; neither contains "ask_user"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a completed subtask counts as merged, also in a record saved before"`
