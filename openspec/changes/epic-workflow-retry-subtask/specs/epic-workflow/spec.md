## MODIFIED Requirements

### Requirement: Each started subtask runs as a normal task lead

The runner SHALL start each subtask as a thread with no parent in a new worktree branched from the newest commit of the base branch on `origin`, so it becomes the lead. Its first message SHALL name the subtask's backlog ID. pi-gui SHALL never start a second lead for a subtask on its own, also across restarts; only a retry the user approved gives a fresh lead. It SHALL run at app start, after a plan approval and every 60 s. Each lead SHALL nest under its workflow thread in the sidebar.

#### Scenario: Leads start in their own worktrees and nest under the workflow

- **WHEN** the plan from "The plan card makes the thread a workflow thread" is approved in a project whose base branch on `origin` has a newer commit than the primary checkout
- **THEN** TASK-1.2 gets one new thread whose workspace is a new worktree of the project with `HEAD` equal to that newest commit on the origin's base branch, whose worktree has task state with stage discuss, whose first user message contains "TASK-1.2", and whose sidebar row has `data-parent-thread` equal to the workflow thread's key
- **AND** TASK-1.1 and TASK-1.3 have no thread
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "leads start in their own worktrees and nest under the workflow"`

#### Scenario: Dependents start after the merge, also after a restart

- **WHEN** after that, TASK-1.2's lead worktree gets task state with stage done and no outcome, the app is closed and launched again with the same user data, and the runner runs
- **THEN** TASK-1.3 has one lead thread nested under the workflow thread, and TASK-1.2 still has exactly one lead thread
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "dependents start after the merge, also after a restart"`

### Requirement: The workflow thread is told when a subtask ends without a merge

When the runner saves a subtask as failed, or as merged because its lead ended with outcome completed, it SHALL send the workflow thread one message naming the subtask, how it ended, the reason and the subtasks waiting on it. For a failed subtask it says they stay blocked, to ask the user with `ask_user` first, and names `update_epic_plan` and `retry`. Each ending SHALL send one message, also across restarts. Messages to one thread SHALL go one at a time, none waiting for a run.

#### Scenario: A failed subtask wakes the workflow thread once

- **WHEN** a workflow with concurrency 3 has: TASK-1.2 saved running, whose lead's task state is at done with outcome closed and reason "fixed elsewhere"; TASK-1.3 saved running with no lead, as after a restart during its start; TASK-1.4 waiting, whose lead start throws "no worktree"; TASK-1.5 waiting, whose lead starts but whose first message fails with "session closed"; and TASK-1.6 waiting on TASK-1.2; the fake workflow thread takes each message 20 ms after it is sent; and the runner runs once, then once more, then a new runner over the saved records runs once
- **THEN** after the first run TASK-1.2, TASK-1.3, TASK-1.4 and TASK-1.5 are saved failed, TASK-1.5 keeps its lead, and TASK-1.6 has no lead
- **AND** after all three runs the workflow thread got exactly four messages, and none was sent before the one before it was taken; the one about TASK-1.2 contains "without a merge", "closed", "fixed elsewhere", "TASK-1.6", "ask_user", "update_epic_plan" and "retry gives it a fresh lead"; the one about TASK-1.3 contains "pi-gui stopped while starting this lead"; the one about TASK-1.4 contains "no worktree"; the one about TASK-1.5 contains "could not start" and "session closed"
- **AND** each of the four was sent with the app sender epic workflow "TASK-1" and its own subtask; the ones about TASK-1.2 and TASK-1.5 name that subtask's lead thread as the thread behind them, and the ones about TASK-1.3 and TASK-1.4 name no thread
- **AND** the first message to TASK-1.5's lead was sent with the app sender epic workflow "TASK-1" and no subtask, and names the workflow thread as the thread behind it
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a failed subtask wakes the workflow thread once"`

### Requirement: The workflow thread changes its plan after the user approves

pi-gui SHALL offer the tool `update_epic_plan`, whose description says to ask the user with `ask_user` first. After the user confirms one card, it SHALL count failed subtasks as done, retry failed or running ones, drop waiting ones, and replace the edges of subtasks not started. Merged subtasks SHALL keep their state, and running ones too unless retried. Plan changes SHALL run between runner passes. A refused, declined or out-of-date change SHALL change nothing.

#### Scenario: An approved plan change is saved

- **WHEN** a workflow of TASK-1 has TASK-1.1 merged, TASK-1.2 failed with a lead and an error, TASK-1.3 failed with an error, TASK-1.4 waiting on TASK-1.2, TASK-1.5 waiting on TASK-1.4, TASK-1.6 waiting, and TASK-1.7 running; and `update_epic_plan` is called in its thread with `satisfied` TASK-1.2, `drop` TASK-1.6 and the edges "TASK-1.4 waits on TASK-1.2" and "TASK-1.5 waits on TASK-1.3", and the user confirms the card
- **THEN** the tool's description contains "ask_user", the card is titled "Change the TASK-1 workflow?" and contains "Count as done: TASK-1.2" and "Drop: TASK-1.6", and the reply says the user approved the change
- **AND** the saved workflow has TASK-1.2 merged with its lead kept and no error, no TASK-1.6, TASK-1.4 waiting on TASK-1.2 only, TASK-1.5 waiting on TASK-1.3 only, and TASK-1.1, TASK-1.3 and TASK-1.7 unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "an approved plan change is saved"`

#### Scenario: Plan changes that are refused, declined or out of date change nothing

- **WHEN** `update_epic_plan` runs with a fake card, once each with: a thread that has no workflow; `satisfied` naming a waiting subtask; `drop` naming a running subtask; an edge whose waiting subtask is running; edges that form a cycle; a valid change the user declines; and a change with an empty list of edges, so the card shows no dependency for TASK-1.4 and TASK-1.5, where TASK-1.5 starts running while the card is open and the user then confirms
- **THEN** the first five replies name the subtask, where there is one, and the problem, and show no card; the sixth says the user did not approve; the seventh says that nothing was changed
- **AND** afterwards the saved workflow is exactly as it was before the first call, apart from TASK-1.5 being running, so TASK-1.4 still waits on TASK-1.2
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "plan changes that are refused, declined or out of date change nothing"`

## ADDED Requirements

### Requirement: A failed or running subtask can be retried with a fresh lead

After the user approves one card, a failed or running subtask SHALL go back to waiting with the same dependencies and no lead, error or archive mark, and SHALL get a fresh lead by the normal start rules. The board's Retry button and the `retry` list of `update_epic_plan` SHALL show the same retry text and give the same result. A running subtask's old lead and its workers SHALL be stopped before the retry is saved. The old lead's thread, worktree, branch and pull request SHALL be kept.

#### Scenario: An approved retry is saved

- **WHEN** a workflow of TASK-1 has TASK-1.1 merged, TASK-1.2 failed with a lead and an error, TASK-1.4 waiting on TASK-1.2, and TASK-1.7 running with lead l7; and `update_epic_plan` is called in its thread with `retry` TASK-1.2 and TASK-1.7, and the user confirms the card
- **THEN** the tool's description contains "retry failed or running subtasks with a fresh lead", the card contains "Retry: TASK-1.2, TASK-1.7.", "The running lead of TASK-1.7 and its workers will be stopped first." and "pull requests are kept", and the reply says the user approved the change
- **AND** the fake host's lead stop was called exactly once, with l7, before the workflow was saved
- **AND** the saved workflow has TASK-1.2 and TASK-1.7 waiting with no lead and no error, TASK-1.4 still waiting on TASK-1.2, and every other subtask unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "an approved retry is saved"`

#### Scenario: Retries that are refused, declined or out of date change nothing

- **WHEN** `update_epic_plan` runs with a fake card, once each with: `retry` naming waiting TASK-1.4; `retry` naming merged TASK-1.1; TASK-1.2 in both `retry` and `satisfied`; a valid retry of TASK-1.7 the user declines; a retry of TASK-1.2 where TASK-1.2 is saved merged while the card is open and the user then confirms; and a retry of TASK-1.7 the user confirms where the lead stop fails with "busy"
- **THEN** the first reply contains "TASK-1.4" and "only a failed or running subtask can be retried"; the second contains "TASK-1.1" and "follow-up"; the third contains "named in retry and in satisfied or drop"; none of the first three showed a card; the fourth says the user did not approve; the fifth and sixth contain "Nothing was changed", and the sixth also contains "could not be stopped" and "busy"
- **AND** the lead stop was called only in the sixth case, and afterwards the saved workflow is exactly as it was before the first call, apart from TASK-1.2 being merged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "retries that are refused, declined or out of date change nothing"`

#### Scenario: A retried subtask gets one fresh lead, after its old lead is stopped

- **WHEN** a workflow with concurrency 3 has TASK-1.2 running with lead lead-1 whose task state is at discuss, TASK-1.3 failed with no lead and the error "no space left on device", and TASK-1.4 waiting on TASK-1.3; the owner saves a retry of TASK-1.2 and TASK-1.3; and the runner runs once
- **THEN** the fake host recorded the stop of lead-1 before any lead start, and one start each for TASK-1.2 and TASK-1.3; both are saved running with new leads, and TASK-1.4 is waiting with no lead
- **AND** when then lead-1's task state and TASK-1.3's new lead's task state are both at done with no outcome, and the runner runs once, then a new runner over the saved records runs once: TASK-1.2 is still running with its new lead, TASK-1.3 is merged, TASK-1.4 has a lead, the workflow thread got no message about TASK-1.2, and leads were started exactly three times in all
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a retried subtask gets one fresh lead, after its old lead is stopped"`

#### Scenario: A retry during a pass is never overwritten

- **WHEN** a workflow has TASK-1.3 running with a lead whose task state is at done with outcome closed, then TASK-1.2 running with lead lead-2 whose task state is at discuss; a runner pass starts and waits in its message about TASK-1.3; while it waits, lead-2's task state moves to done with no outcome and the owner is asked to retry TASK-1.2 with the statuses saved at that moment; then the message is taken
- **THEN** the retry is not saved, and its reason contains "changed while the card was open"
- **AND** TASK-1.2 is saved merged with lead lead-2, the lead stop was never called, and no lead was started for TASK-1.2
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a retry during a pass is never overwritten"`

#### Scenario: Retry on the board stops the running lead and its worker and starts a fresh lead

- **WHEN** the plan from "The plan card makes the thread a workflow thread" is approved, TASK-1.2's lead is running and waits on a question, and a worker of that lead is running
- **THEN** the board shows exactly one Retry button, on TASK-1.2's row
- **AND** when the user presses it, a dialog shows that contains "Retry TASK-1.2?" and "The running lead of TASK-1.2 and its workers will be stopped first."; when the user dismisses it, TASK-1.2 keeps the same lead and that lead is still running
- **AND** when the user presses Retry again and accepts, and the runner runs: the old lead and its worker are idle and not archived, the old lead's worktree folder still exists, TASK-1.2 has a lead with another session id, the old lead's sidebar row has no `data-parent-thread` while the new lead's sidebar row has `data-parent-thread` equal to the workflow thread's key, and pressing TASK-1.2's row selects that new lead
- **AND** when that new lead's task state then reaches done with outcome closed and the runner runs, TASK-1.2's row shows "Failed" and has a Retry button
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "retry on the board stops the running lead and its worker and starts a fresh lead"`
