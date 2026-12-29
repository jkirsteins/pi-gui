## RENAMED Requirements

- FROM: `### Requirement: The workflow thread changes its plan after the user approves`
- TO: `### Requirement: The workflow thread changes its plan as Design and plan approval lets it`
- FROM: `### Requirement: The workflow thread adds subtasks of the parent after the user approves`
- TO: `### Requirement: The workflow thread adds subtasks of the parent like any plan change`

## MODIFIED Requirements

### Requirement: The workflow thread is told when a subtask ends without a merge

When the runner saves a subtask as failed, or as merged because its lead ended with outcome completed, it SHALL send the workflow thread one message: the subtask, how it ended, why, and the subtasks waiting on it. For a failed subtask it says they stay blocked, names `update_epic_plan`, and says to ask the user with `ask_user` first or, when the thread decides its plan changes, to decide. Messages SHALL go once, also across restarts, one at a time, none waiting for a run to end.

#### Scenario: A failed subtask wakes the workflow thread once

- **WHEN** a workflow with concurrency 3 has: TASK-1.2 saved running, whose lead's task state is at done with outcome closed and reason "fixed elsewhere"; TASK-1.3 saved running with no lead, as after a restart during its start; TASK-1.4 waiting, whose lead start throws "no worktree"; TASK-1.5 waiting, whose lead starts but whose first message fails with "session closed"; and TASK-1.6 waiting on TASK-1.2; the fake workflow thread takes each message 20 ms after it is sent; and the runner runs once, then once more, then a new runner over the saved records runs once
- **THEN** after the first run TASK-1.2, TASK-1.3, TASK-1.4 and TASK-1.5 are saved failed, TASK-1.5 keeps its lead, and TASK-1.6 has no lead
- **AND** after all three runs the workflow thread got exactly four messages, and none was sent before the one before it was taken; the one about TASK-1.2 contains "without a merge", "closed", "fixed elsewhere", "TASK-1.6", "ask_user" and "update_epic_plan"; the one about TASK-1.3 contains "The app stopped while starting this lead"; the one about TASK-1.4 contains "no worktree"; the one about TASK-1.5 contains "could not start" and "session closed"
- **AND** each of the four was sent with the app sender epic workflow "TASK-1" and its own subtask; the ones about TASK-1.2 and TASK-1.5 name that subtask's lead thread as the thread behind them, and the ones about TASK-1.3 and TASK-1.4 name no thread
- **AND** the first message to TASK-1.5's lead was sent with the app sender epic workflow "TASK-1" and no subtask, and names the workflow thread as the thread behind it
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a failed subtask wakes the workflow thread once"`

#### Scenario: A failed subtask's message tells a thread that decides its plan changes to decide

- **WHEN** a workflow has TASK-1.2 running, whose lead's task state is at done with outcome closed and reason "fixed elsewhere", and TASK-1.6 waiting on TASK-1.2; the fake host says that the workflow thread decides its plan changes; and the runner runs once
- **THEN** the workflow thread got exactly one message; it contains "closed", "fixed elsewhere", "TASK-1.6", "update_epic_plan" and "lead_decisions.design", and does not contain "ask_user"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a failed subtask's message tells a thread that decides its plan changes to decide"`

### Requirement: The workflow thread changes its plan as Design and plan approval lets it

pi-gui SHALL offer the tool `update_epic_plan`. It SHALL change the calling thread's workflow: count failed subtasks as done, drop waiting ones, and replace the edges of subtasks not started. Unless the thread decides its plan changes, the user SHALL confirm one card first. Merged and running subtasks SHALL keep their state. A refused or declined change, or one where a subtask's status changed before the save, SHALL change nothing. The description SHALL say when to ask the user first.

#### Scenario: An approved plan change is saved

- **WHEN** a workflow of TASK-1 has TASK-1.1 merged, TASK-1.2 failed with a lead and an error, TASK-1.3 failed with an error, TASK-1.4 waiting on TASK-1.2, TASK-1.5 waiting on TASK-1.4, TASK-1.6 waiting, and TASK-1.7 running; and `update_epic_plan` is called in its thread with `satisfied` TASK-1.2, `drop` TASK-1.6 and the edges "TASK-1.4 waits on TASK-1.2" and "TASK-1.5 waits on TASK-1.3", and the user confirms the card
- **THEN** the tool's description contains "ask_user" and "lead_decisions.design", the card is titled "Change the TASK-1 workflow?" and contains "Count as done: TASK-1.2" and "Drop: TASK-1.6", and the reply says the user approved the change
- **AND** the saved workflow has TASK-1.2 merged with its lead kept and no error, no TASK-1.6, TASK-1.4 waiting on TASK-1.2 only, TASK-1.5 waiting on TASK-1.3 only, and TASK-1.1, TASK-1.3 and TASK-1.7 unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "an approved plan change is saved"`

#### Scenario: Plan changes that are refused, declined or out of date change nothing

- **WHEN** `update_epic_plan` runs with a fake card, once each with: a thread that has no workflow; `satisfied` naming a waiting subtask; `drop` naming a running subtask; an edge whose waiting subtask is running; edges that form a cycle; a valid change the user declines; and a change with an empty list of edges, so the card shows no dependency for TASK-1.4 and TASK-1.5, where TASK-1.5 starts running while the card is open and the user then confirms
- **THEN** the first five replies name the subtask, where there is one, and the problem, and show no card; the sixth says the user did not approve; the seventh says that nothing was changed
- **AND** afterwards the saved workflow is exactly as it was before the first call, apart from TASK-1.5 being running, so TASK-1.4 still waits on TASK-1.2
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "plan changes that are refused, declined or out of date change nothing"`

### Requirement: The workflow thread adds subtasks of the parent like any plan change

`update_epic_plan` SHALL take `add`, a list of subtask IDs. Each SHALL be a subtask of the workflow's parent task in the backlog and not yet in the workflow. An added subtask SHALL get its title and ordinal from the backlog. It SHALL be merged when its backlog status is the final status, and waiting otherwise. It SHALL count as not started for `edges`. The change SHALL need the same approval as other plan changes. The runner SHALL start an added subtask like any other subtask.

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

## ADDED Requirements

### Requirement: Only a workflow thread that is no subtask lead decides its plan changes

A thread SHALL decide its plan changes only when its `design` value is "lead" and it is not a workflow subtask lead, also when that lead runs a workflow of its own. For every other thread the card SHALL show and `lead_decisions` SHALL be ignored. A change saved with no card SHALL be checked against this rule again in the step that saves it. `propose_epic_plan` SHALL always show its card.

#### Scenario: Only a workflow thread that is no subtask lead decides its plan changes

- **WHEN** an app state has a workflow thread W whose subtask TASK-1.2 has the lead L, and L runs a workflow of its own; and the shared rule is asked for W and for L, first with every type at "ask", then with W and L each pinning `design` to "lead", then with no pins and the project default of `design` at "lead"
- **THEN** W decides in the second and the third case only, and L decides in none
- **AND** with L calling `update_epic_plan` for a valid change with a complete `lead_decisions.design` in the third case, the card "Change the TASK-1.2 workflow?" is shown, its options carry the `decisionType` `design`, and after the user confirms no decision entry is posted and the reply says the user approved the change
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "only a workflow thread that is no subtask lead decides its plan changes"`

#### Scenario: A switch to Ask me before the save stops a change with no card

- **WHEN** the thread decides its plan changes, `update_epic_plan` is called with `drop` TASK-1.6 and a complete `lead_decisions.design`, and the thread stops deciding after the tool read the rule and before the save
- **THEN** the reply says that the user must approve the change on a card and that nothing was changed, no card is shown, no entry is posted, and the saved workflow is exactly as before the call
- **AND** the same call made again shows the card "Change the TASK-1 workflow?"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "a switch to Ask me before the save stops a change with no card"`

### Requirement: A saved plan decision always reaches the thread

The decision entry SHALL be saved in one write with the plan it belongs to. It SHALL stay saved until the thread's session file has it. Until then pi-gui SHALL try again on each pass of the runner, also after a restart of the app or of the thread's runtime. The thread SHALL get each entry once.

#### Scenario: A decision entry that was lost after the save is posted later, once

- **WHEN** the thread decides its plan changes; `update_epic_plan` is called with `drop` TASK-1.6 and a complete `lead_decisions.design`, and posting the entry fails with "The pi runtime process exited"; then a new workflow owner over the saved records runs three passes, where the thread answers "not in the session file yet" to the first and "in the session file" to the second
- **THEN** after the call the saved workflow has no TASK-1.6 and holds the one entry, and the workflow the window gets does not have it
- **AND** the first two passes post that entry with the same id, the saved workflow holds no entry after the second, and the third pass posts nothing
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "a decision entry that was lost after the save is posted later, once"`

#### Scenario: A note posted by id is in the thread once and is reported only when it is saved

- **WHEN** a real pi session with a scripted model is in a run, and the driver is asked twice to add the note "n1"; the run ends and it is asked again; and the session is closed and opened and it is asked once more
- **THEN** both calls during the run answer false, and the transcript does not have the note yet; both later calls answer true; and the transcript has the note exactly once
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a note posted by id is in the thread once" packages/pi-sdk-driver/test/custom-message-transcript.test.mts`

### Requirement: A plan change the workflow lead decides shows no card and posts a decision entry

A thread that decides its plan changes SHALL pass `lead_decisions.design` with why, cost and impact to `update_epic_plan`. A missing or empty field SHALL be refused with nothing changed. After the change is saved, and only then, one `pi-gui.decision` entry of type `design`, decided by the workflow lead, SHALL say what changed. No card SHALL show.

#### Scenario: On Lead decides a plan change is saved with no card and one decision entry

- **WHEN** the workflow of TASK-1 is as in the scenario "An approved plan change is saved", the backlog also has TASK-1.8, the thread decides its plan changes, and `update_epic_plan` is called with `satisfied` TASK-1.2, `drop` TASK-1.6, `add` TASK-1.8, the edges "TASK-1.4 waits on TASK-1.2" and "TASK-1.5 waits on TASK-1.3", and `lead_decisions.design` with the why "A.", the cost "None." and the impact "B."
- **THEN** no card is shown, and the saved workflow has TASK-1.2 merged, no TASK-1.6, TASK-1.8 waiting on nothing, TASK-1.4 waiting on TASK-1.2 only and TASK-1.5 waiting on TASK-1.3 only
- **AND** exactly one `pi-gui.decision` entry is posted, with type `design`, `decidedBy` "workflow-lead", the why "A.", the cost "None.", the impact "B." and the what "Changed the TASK-1 workflow. Count as done: TASK-1.2. Drop: TASK-1.6. Add: TASK-1.8. TASK-1.5 waits on TASK-1.3. TASK-1.8 waits on nothing."
- **AND** the reply says "You changed the plan" and does not say that the user approved
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "on Lead decides a plan change is saved with no card and one decision entry"`

#### Scenario: On Lead decides a refused or out of date plan change saves nothing and posts no entry

- **WHEN** the thread decides its plan changes, and `update_epic_plan` is called, once each, with: a valid change and no `lead_decisions`; the same change with a `lead_decisions.design` whose cost is " "; `drop` naming a running subtask with a complete `lead_decisions.design`; and `drop` TASK-1.6 with a complete `lead_decisions.design`, where TASK-1.4 starts running after the tool read the workflow and before the save
- **THEN** the first two replies name `lead_decisions.design` and the missing fields: "why", "cost" and "impact" in the first, only "cost" in the second; the third says that only a waiting subtask can be dropped; the fourth says that nothing was changed and to decide again
- **AND** no call shows a card or posts an entry, and the saved workflow is as before the first call, apart from TASK-1.4 being running
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "on Lead decides a refused or out of date plan change saves nothing and posts no entry"`

#### Scenario: On Lead decides a plan change shows a decision entry and no card in the app

- **WHEN** the Electron app runs a workflow of TASK-1 that the user approved on the plan card, the user sets "Design and plan approval" to "Lead decides" in the thread's Decisions control, TASK-1.4 "Late" is then filed under TASK-1 in the backlog, and the workflow thread calls `update_epic_plan` with `add` TASK-1.4, the edges "TASK-1.3 waits on TASK-1.2" and "TASK-1.4 waits on TASK-1.2", and `lead_decisions.design` with the why "TASK-1.4 is in the epic.", the cost "One more lead." and the impact "TASK-1.4 joins the epic."
- **THEN** the transcript has one `[data-testid="timeline-decision"]` element with `data-decided-by` "workflow-lead" that contains "Decided by the workflow lead", "Design and plan approval", "Add: TASK-1.4.", and the why, the cost and the impact
- **AND** the thread shows no `[data-question-card]`, the board shows a row for TASK-1.4, and the saved workflow has TASK-1.4 waiting on TASK-1.2
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "on Lead decides a plan change shows a decision entry and no card in the app"`

### Requirement: The workflow agent's instructions say who decides plan changes

When the thread decides its plan changes, the workflow agent's instructions SHALL say so and name `lead_decisions.design`. Otherwise they SHALL say that a new task joins the running workflow only when the user agrees.

#### Scenario: The workflow agent is told who decides plan changes

- **WHEN** the workflow agent's instructions are built for the workflow of TASK-1, once for a thread that decides its plan changes and once for a thread that does not
- **THEN** the first contain "It joins the running workflow only when you add it with update_epic_plan." and "Changes to this workflow's plan are yours to decide.", name `lead_decisions.design`, and do not contain "only when the user agrees"
- **AND** the second contain "It joins the running workflow only when the user agrees and you add it with update_epic_plan." and do not contain "Changes to this workflow's plan are yours to decide."
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-agent.spec.ts -g "the workflow agent is told who decides plan changes"`
