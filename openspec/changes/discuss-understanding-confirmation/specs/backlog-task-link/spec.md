## MODIFIED Requirements

### Requirement: The lead is offered a backlog task when leaving discuss

When `set_stage` moves a task from discuss to design in a project with a backlog, and no backlog task is passed or recorded, it SHALL first ask the user on a card whether to file a backlog task, unless the user declined before in this task. Only "Continue without one" SHALL let the stage change.

#### Scenario: Filing a task keeps discuss

- **WHEN** the lead of a task in discuss, in a project with a backlog and no recorded backlog task, calls `set_stage` with `stage: "design"` and the user picks "File a backlog task"
- **THEN** the reply says the stage stays discuss and names `task_create`, `dependencies`, `Related tasks:` and `backlog_task`, the task state file is unchanged, and the stage is still discuss
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-offer.test.ts "choosing to file a backlog task keeps the stage at discuss"`

#### Scenario: Declining moves on and is not asked again

- **WHEN** the user picks "Continue without one", then the lead calls `set_stage` with `stage: "discuss"` and then with `stage: "design"` again
- **THEN** the first call replies "Stage is now design" and the task state holds `"backlogOffer": "declined"`, and the backlog task card is shown only once over all calls
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-offer.test.ts "declining the backlog task moves to design and is not asked again"`

#### Scenario: A closed card keeps discuss

- **WHEN** the card is closed without an answer
- **THEN** the reply says the stage stays discuss and tells the lead to act on a following reply or wait, and the task state file is unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-offer.test.ts "closing the backlog task card keeps the stage at discuss"`

#### Scenario: No card when a backlog task is known or the task ends

- **WHEN** in a project with a backlog the lead calls `set_stage` with `stage: "design"` and `backlog_task: "TASK-77"`, or calls it with `stage: "design"` after "TASK-77" was recorded, or, in a task with no pull request, calls it from discuss with `stage: "done"`, `outcome: "closed"` and a `reason`
- **THEN** no backlog task card is shown in any of these calls, the first two calls reply "Stage is now design", and the third call ends the task with the stage at done
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-offer.test.ts "no backlog task card when a task is passed, recorded, or the task ends"`

#### Scenario: No card without a backlog

- **WHEN** the project's primary checkout has no backlog and the lead calls `set_stage` with `stage: "design"` from discuss
- **THEN** no backlog task card is shown, the reply says "Stage is now design", and the task state has no `backlogOffer`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-offer.test.ts "no backlog task card in a project without a backlog"`

## ADDED Requirements

### Requirement: The backlog task card comes before the understanding card

When both cards apply to one move from discuss to design, the backlog task card SHALL come first. "File a backlog task" SHALL refuse the call before the understanding card is shown. A "Continue without one" answer SHALL be kept even when the understanding is not confirmed in the same call.

#### Scenario: The backlog task card comes before the understanding card

- **WHEN** in a project with a backlog and no recorded backlog task, the lead calls `set_stage` with `stage: "design"` and an `understanding` three times: first the user picks "File a backlog task"; then the user picks "Continue without one" and then "No, needs changes"; then the user picks "Yes, that's right"
- **THEN** the first call shows only the backlog task card; the second call shows the backlog task card and then the card "Does this capture what you want?", keeps the stage at discuss, and leaves the task state with `"backlogOffer": "declined"` and no `understanding`; the third call shows only the card "Does this capture what you want?" and replies "Stage is now design"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-offer.test.ts "the backlog task card comes before the understanding card and its decline is kept"`
