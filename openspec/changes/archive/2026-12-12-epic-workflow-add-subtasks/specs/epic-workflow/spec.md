## ADDED Requirements

### Requirement: The workflow thread adds subtasks of the parent after the user approves

`update_epic_plan` SHALL take `add`, a list of subtask IDs. Each SHALL be a subtask of the workflow's parent task in the backlog and not yet in the workflow. An added subtask SHALL get its title and ordinal from the backlog. It SHALL be merged when its backlog status is the final status, and waiting otherwise. It SHALL count as not started for `edges`. The change SHALL wait for the same card as other plan changes. The runner SHALL start an added subtask like any other subtask.

#### Scenario: An approved add of subtasks is saved

- **WHEN** the workflow of TASK-1 from the scenario above runs, the backlog also has TASK-1.8 (To Do, ordinal 8000), TASK-1.9 (Done) and TASK-1.10 (To Do) as subtasks of TASK-1, and the user confirms each card; and `update_epic_plan` is called with `add` TASK-1.8 and TASK-1.9 and the edges "TASK-1.8 waits on TASK-1.1", "TASK-1.9 waits on TASK-1.1", "TASK-1.4 waits on TASK-1.8" and "TASK-1.5 waits on TASK-1.4"; and then with `add` TASK-1.10 and no edges
- **THEN** the tool's description contains "ask_user" and "filed under the parent"; the workflow agent instructions contain "joins the running workflow only when the user agrees and you add it with update_epic_plan" and do not contain "it is not part of the running workflow"; the first card contains "Add: TASK-1.8, TASK-1.9.", "| TASK-1.8 | TASK-1.1 |", "| TASK-1.4 | TASK-1.8 |" and "Done already: TASK-1.1, TASK-1.9."; the second card contains "Add: TASK-1.10." and "| TASK-1.10 | - |"; both replies say the user approved the change
- **AND** the saved workflow has TASK-1.8 waiting on TASK-1.1 with title "Title TASK-1.8" and ordinal 8000; TASK-1.9 merged with title "Title TASK-1.9", waiting on TASK-1.1; TASK-1.10 waiting on nothing with title "Title TASK-1.10"; TASK-1.4 waiting on TASK-1.8 only; TASK-1.5 waiting on TASK-1.4 only; and TASK-1.1, TASK-1.2, TASK-1.3, TASK-1.6 and TASK-1.7 unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "an approved add of subtasks is saved"`

#### Scenario: Adds that are refused, declined or out of date change nothing

- **WHEN** the backlog of the scenario above also has TASK-9 with no parent, and `update_epic_plan` runs with a fake card, once each with: `add` TASK-9; `add` TASK-1.4; `add` TASK-1.8 with the edges "TASK-1.8 waits on TASK-1.4" and "TASK-1.4 waits on TASK-1.8"; `add` TASK-1.8 that the user declines; and `add` TASK-1.8 where a TASK-1.8 node is put into the saved workflow while the card is open and the user then confirms
- **THEN** the first reply contains "TASK-9" and "is not a subtask of TASK-1"; the second contains "TASK-1.4" and "is already in the workflow"; the third contains "cycle"; none of the first three shows a card; the fourth says the user did not approve; the fifth says that nothing was changed
- **AND** afterwards the saved workflow is exactly as it was before the first call, apart from the one TASK-1.8 node put in while the card was open
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "adds that are refused, declined or out of date change nothing"`

#### Scenario: An added subtask starts once its dependencies are merged

- **WHEN** a saved workflow with concurrency 3 has TASK-1.1 merged and TASK-1.2 running with a lead at stage discuss; and a change that adds TASK-1.3 waiting on TASK-1.1 and TASK-1.4 waiting on TASK-1.2 is saved through the workflow owner's `changeWorkflow`, with `seen` matching the saved statuses; and the runner then runs once
- **THEN** the change is saved, TASK-1.3 is running with a lead, TASK-1.4 is waiting with no lead, and exactly one lead was started
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "an added subtask starts once its dependencies are merged"`

#### Scenario: The add card is shown and approved in the app

- **WHEN** the Electron app runs a workflow of TASK-1 that the user approved on the plan card, TASK-1.4 "Late" is then filed under TASK-1 in the backlog, and the workflow thread calls `update_epic_plan` with `add` TASK-1.4 and the edges "TASK-1.3 waits on TASK-1.2" and "TASK-1.4 waits on TASK-1.2"
- **THEN** the thread shows a card that contains "Change the TASK-1 workflow?", "Add: TASK-1.4." and a table row with the cells "TASK-1.4" and "TASK-1.2"
- **AND** after the user clicks confirm, the board shows a row for TASK-1.4, and the saved workflow has TASK-1.4 with title "Late", status waiting and waiting on TASK-1.2
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "the add card is shown and approved in the app"`
