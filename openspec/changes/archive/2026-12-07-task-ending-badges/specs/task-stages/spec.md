## MODIFIED Requirements

### Requirement: Thread names show role and stage

The system SHALL name a worker thread by its role and task, and the lead thread by the task's stage and name. At done the lead's tag SHALL say how the task ended: "[Merged]" with no outcome, "[Done]" with outcome completed, and "[Closed]" with outcome closed.

#### Scenario: Worker thread name

- **WHEN** a reviewer works on the task "bump pi"
- **THEN** its thread is named "Reviewer: bump pi"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "worker threads are named by role and task"`

#### Scenario: Lead thread name

- **WHEN** the task "bump pi" is in the design stage
- **THEN** the lead thread is named "[Design] bump pi"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the lead thread is named by stage and task"`

#### Scenario: Lead name at done says how the task ended

- **WHEN** the lead name is built for the task "bump pi" at stage done with no outcome, with outcome completed, with outcome closed, and with no outcome and backlog task "TASK-9"
- **THEN** the names are "[Merged] bump pi", "[Done] bump pi", "[Closed] bump pi" and "[Merged] TASK-9: bump pi"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/roles.test.ts "the lead at done is named by how the task ended"`

## REMOVED Requirements

### Requirement: A task can be closed without merging

**Reason**: Closing asked the user in a confirm card and then the archive card asked again. The user wants one ask at the end, and a second way to end without merging (completed).

**Migration**: Replaced by "A task can end without merging, as completed or closed", which covers both outcomes and shows no card. Tests "closing a task without merging asks the user and moves it to done", "a task whose pull request is closed can be closed" and "declining the close card leaves the task unchanged" in `plugins/lifecycle/test/lifecycle-close.test.ts` are replaced by the tests named in the new requirement.

### Requirement: Closing is refused where it does not apply

**Reason**: It covered only the closed outcome and asserted that no card was shown on refusal; with no card at all it is restated for both outcomes.

**Migration**: Replaced by "Ending without merging is refused where it does not apply". Test "closing is refused without a card when it does not apply" is replaced by "ending without merging is refused when it does not apply".

### Requirement: The closed outcome lasts until the task moves

**Reason**: It covered only the closed outcome.

**Migration**: Replaced by "An ending outcome lasts until the task moves", which covers both outcomes. Tests "moving a closed task back clears the outcome" and "the closed outcome is saved and read back" are replaced by "moving a finished task back clears the outcome" and "the completed and closed outcomes are saved and read back".

## ADDED Requirements

### Requirement: A task can end without merging, as completed or closed

The lead SHALL be able to move a task from any stage to done without a merged pull request by calling `set_stage` with `stage: "done"`, `outcome: "completed"` or `outcome: "closed"`, and a reason. No confirm card SHALL be shown. The task then records the outcome, the lead is named "[Done] <task>" for completed and "[Closed] <task>" for closed, the reply contains the reason, and the task-done signal is sent once.

#### Scenario: Completing a task moves it to Done without a card

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree whose task state is in the build stage with task name "look into it", the session holds the lead role, a fake `gh` first on `PATH` reports that the branch has no pull request, the fake UI records every `confirm` call, and `set_stage` is called with `stage: "done"`, `outcome: "completed"` and `reason: "root cause found"`
- **THEN** no `confirm` call was made
- **AND** the saved task state has stage done and outcome completed, the session name is "[Done] look into it", the reply contains "root cause found", and the task-done signal was emitted exactly once with the lead's session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "completing a task without merging moves it to done without a card"`

#### Scenario: Closing a task moves it to Done without a card

- **WHEN** the same setup is used with task name "drop it" and `set_stage` is called with `stage: "done"`, `outcome: "closed"` and `reason: "fixed elsewhere"`
- **THEN** no `confirm` call was made
- **AND** the saved task state has stage done and outcome closed, the session name is "[Closed] drop it", the reply contains "fixed elsewhere", and the task-done signal was emitted exactly once with the lead's session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "closing a task without merging moves it to done without a card"`

#### Scenario: A closed pull request may be left behind

- **WHEN** the same setup is used but the fake `gh` reports the branch's pull request in state CLOSED, once with `outcome: "completed"` and once, in a fresh worktree, with `outcome: "closed"`
- **THEN** the saved task state has stage done and outcome completed in the first, and stage done and outcome closed in the second
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "a task whose pull request is closed can be completed or closed"`

### Requirement: Ending without merging is refused where it does not apply

The system SHALL refuse `set_stage` with an outcome and leave the task unchanged when the outcome is neither completed nor closed, when the reason is missing or blank, when `outcome` is given with a stage other than done, when the task's pull request is open or merged, or when its state cannot be read for a reason other than the branch having no pull request.

#### Scenario: Ending is refused when it does not apply

- **WHEN** `set_stage` is called with `stage: "done"` and, for each of the outcomes completed and closed, starting from the build stage each time: the fake `gh` reports an OPEN pull request; it reports a MERGED pull request; it exits non-zero with an authentication error; the reason is missing; the reason is only spaces; the stage is review instead of done; and once more with `outcome: "abandoned"` and a reason
- **THEN** each call is refused, no `confirm` call is made, no task-done signal is emitted, and the saved task state still has stage build and no outcome
- **AND** the reply for the open pull request says it must be closed first, the reply for the merged pull request says to use done without an outcome, and the reply for "abandoned" names both "completed" and "closed"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "ending without merging is refused when it does not apply"`

### Requirement: The lead can switch a finished task between endings

While a task is at done, the lead SHALL be able to change how it ended by calling `set_stage` with `stage: "done"` again: with the other outcome, which runs the same checks as ending without merging, or with no outcome, which runs the merged gate. The stored outcome and the lead's name SHALL follow, and the task-done signal SHALL NOT be sent again. A refused switch SHALL leave the outcome and name unchanged.

#### Scenario: Switching between the three endings

- **WHEN** a task "drop it" is closed with no pull request as in "Closing a task moves it to Done without a card"; then `set_stage` is called with `stage: "done"`, `outcome: "completed"` and a reason; then with `stage: "done"` and no outcome while the fake `gh` still reports no pull request; then the fake `gh` is switched to report a MERGED pull request and `set_stage` is called with `stage: "done"` and no outcome; then `set_stage` is called with `stage: "done"`, `outcome: "closed"` and a reason
- **THEN** after the second call the saved outcome is completed and the session name is "[Done] drop it"
- **AND** the third call is refused with a reply saying the pull request is not merged, the outcome stays completed and the name stays "[Done] drop it"
- **AND** after the fourth call the saved state is stage done with no outcome and the session name is "[Merged] drop it"
- **AND** the fifth call is refused with a reply saying to use done without an outcome, and the state and name are unchanged
- **AND** across all five calls the task-done signal was emitted exactly once, by the first call
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "the lead can switch a finished task between endings"`

### Requirement: An ending outcome lasts until the task moves

The system SHALL keep the completed or closed outcome in the task state across restarts, SHALL drop any other outcome value when reading the state, and SHALL remove the outcome when the task moves to any stage other than done, naming the lead by that stage again.

#### Scenario: Moving a finished task back clears the outcome

- **WHEN** a task "drop it" completed as in "Completing a task moves it to Done without a card" is moved back with `set_stage` to the design stage, and in a fresh worktree a task closed the same way is moved back to the design stage
- **THEN** in both the saved task state has stage design and no outcome, and the session name is "[Design] drop it"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "moving a finished task back clears the outcome"`

#### Scenario: The outcome survives a restart

- **WHEN** a task state with stage done and outcome completed is written and read back, the same with outcome closed, and a state file with an unknown outcome value "abandoned" is read
- **THEN** the first reads back with outcome completed, the second with outcome closed, and the third with stage done and no outcome
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "the completed and closed outcomes are saved and read back"`
