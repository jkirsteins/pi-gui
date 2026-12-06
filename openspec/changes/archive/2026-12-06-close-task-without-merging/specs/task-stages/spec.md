## ADDED Requirements

### Requirement: A task can be closed without merging

The lead SHALL be able to move a task from any stage to Done without a merged pull request by calling `set_stage` with `stage: "done"`, `outcome: "closed"` and a reason, after the user confirms in a card titled "Close without merging: <task>" that shows the reason. The task then records the outcome closed, the lead is named "[Closed] <task>", and the task-done signal is sent once. When the user declines, the task SHALL stay unchanged.

#### Scenario: Closing asks the user and moves the task to Done

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree whose task state is in the build stage with task name "drop it", the session holds the lead role, a fake `gh` first on `PATH` reports that the branch has no pull request, the fake UI confirms, and `set_stage` is called with `stage: "done"`, `outcome: "closed"` and `reason: "fixed elsewhere"`
- **THEN** exactly one confirm card was shown, titled "Close without merging: drop it", with a message containing "fixed elsewhere"
- **AND** the saved task state has stage done and outcome closed, the session name is "[Closed] drop it", and the task-done signal was emitted exactly once with the lead's session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "closing a task without merging asks the user and moves it to done"`

#### Scenario: A closed pull request may be left behind

- **WHEN** the same setup is used but the fake `gh` reports the branch's pull request in state CLOSED, and the fake UI confirms
- **THEN** the saved task state has stage done and outcome closed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "a task whose pull request is closed can be closed"`

#### Scenario: Declining keeps the task where it was

- **WHEN** the same setup is used but the fake UI declines the confirm card
- **THEN** the saved task state still has stage build and no outcome, the session name is unchanged, no task-done signal was emitted, and the reply says the user did not confirm
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "declining the close card leaves the task unchanged"`

### Requirement: Closing is refused where it does not apply

The system SHALL refuse a close without showing a card and leave the task unchanged when the reason is missing or blank, when `outcome` is given with a stage other than done, when the task's pull request is open or merged, or when its state cannot be read for a reason other than the branch having no pull request.

#### Scenario: Close is refused without a card when it does not apply

- **WHEN** `set_stage` with `outcome: "closed"` is called in each of these cases, starting from the build stage each time: the fake `gh` reports an OPEN pull request; it reports a MERGED pull request; it exits non-zero with an authentication error; the reason is missing; the reason is only spaces; the stage is review instead of done
- **THEN** each call is refused, no confirm card is shown, no task-done signal is emitted, and the saved task state still has stage build and no outcome
- **AND** the reply for the open pull request says it must be closed first, and the reply for the merged pull request says to use done without an outcome
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "closing is refused without a card when it does not apply"`

### Requirement: The closed outcome lasts until the task moves

The system SHALL keep the closed outcome in the task state across restarts, and SHALL remove it when the task moves to any other stage, naming the lead by that stage again.

#### Scenario: Reopening a closed task clears the outcome

- **WHEN** a task closed as in "Closing asks the user and moves the task to Done" is moved back with `set_stage` to the design stage
- **THEN** the saved task state has stage design and no outcome, and the session name is "[Design] drop it"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "moving a closed task back clears the outcome"`

#### Scenario: The outcome survives a restart

- **WHEN** a task state with stage done and outcome closed is written and read back, and a state file with an unknown outcome value "abandoned" is read
- **THEN** the first reads back with outcome closed, and the second reads back with stage done and no outcome
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "the closed outcome is saved and read back"`
