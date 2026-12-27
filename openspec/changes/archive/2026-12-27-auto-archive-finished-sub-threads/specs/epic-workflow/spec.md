## REMOVED Requirements

### Requirement: Finished leads are archived with their workers

**Reason**: It kept closed leads in the sidebar. The user wants subtask leads of every outcome archived (TASK-437.4).

**Migration**: Replaced by "Finished leads of every outcome are archived with their workers". Its retry scenario moves there unchanged.

## ADDED Requirements

### Requirement: Finished leads of every outcome are archived with their workers

When the runner finds a subtask merged or failed and its lead's task state at done, with any outcome, it SHALL archive the lead's workers and then the lead, as the sidebar's Archive does, without a card, and save that it did. It SHALL archive the lead only while it is idle and never stop it. A failed archive SHALL be tried again on a later run. Each lead is archived at most once. A failed subtask whose lead never reached done SHALL NOT be archived.

#### Scenario: A lead archive that fails or finds the lead busy is tried again later

- **WHEN** the runner runs twice over a workflow with TASK-1.2 and TASK-1.3 merged, each lead at done with no outcome and with one worker, through the real workspace owner over a fake store whose guarded idle archive fails once with "write failed" for TASK-1.2's lead, and whose TASK-1.3 lead starts a run while TASK-1.3's worker is being archived in the first run
- **THEN** after the first run TASK-1.2's lead is not archived and its subtask is not marked; after the second run it is archived and marked
- **AND** TASK-1.3's lead was never stopped, is not archived and is not marked, and its worker is archived
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-archive.spec.ts -g "a lead archive that fails or finds the lead busy is tried again later"`

### Requirement: An archived closed subtask stays actionable

The archive SHALL NOT change a subtask's status. A closed subtask SHALL stay "Failed" on the board, its "ended without a merge" message SHALL still reach the workflow thread, and `update_epic_plan` SHALL still accept it in `satisfied`. The workflow lead instructions SHALL say that pi-gui archives the lead and its workers when the task ends, whatever the outcome.

#### Scenario: Finished leads of any outcome are archived with their workers

- **WHEN** in the desktop app the workflow of TASK-1 runs with no edges, the leads of TASK-1.2 and TASK-1.4 each start a worker thread, the lead task states become: TASK-1.2 done with no outcome, TASK-1.3 done with outcome completed, TASK-1.4 done with outcome closed, every lead is idle, and the runner runs twice
- **THEN** the archived threads are exactly the three leads and the two workers, the workflow thread is still the selected thread, and the worktree folders of the three leads are removed
- **AND** the workflow thread's transcript holds a message that starts with "Subtask TASK-1.4 (" and contains "ended without a merge: its lead closed it.", and the board rows read TASK-1.2 "Done", TASK-1.3 "Done" and TASK-1.4 "Failed"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "finished leads of any outcome are archived with their workers"`

#### Scenario: The workflow lead instructions say every ending archives

- **WHEN** the lifecycle prompt `plugins/lifecycle/prompts/workflow-lead.md` is read
- **THEN** it contains "pi-gui archives this thread and its workers when the task ends, whatever the outcome." and does not contain "ends merged or completed"
- **Verified by:** `grep -qF "pi-gui archives this thread and its workers when the task ends, whatever the outcome." plugins/lifecycle/prompts/workflow-lead.md && ! grep -qF "ends merged or completed" plugins/lifecycle/prompts/workflow-lead.md`
