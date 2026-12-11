## MODIFIED Requirements

### Requirement: A task can end without merging, as completed or closed

The lead SHALL be able to move a task from any stage to done without a merged pull request by calling `set_stage` with `stage: "done"`, `outcome: "completed"` or `outcome: "closed"`, and a reason. No confirm card SHALL be shown. The task then records the outcome and the reason in its task state, the lead is named "[Done] <task>" for completed and "[Closed] <task>" for closed, the reply contains the reason, and the task-done signal is sent once.

#### Scenario: Completing a task moves it to Done without a card

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree whose task state is in the build stage with task name "look into it", the session holds the lead role, a fake `gh` first on `PATH` reports that the branch has no pull request, the fake UI records every `confirm` call, and `set_stage` is called with `stage: "done"`, `outcome: "completed"` and `reason: "root cause found"`
- **THEN** no `confirm` call was made
- **AND** the saved task state has stage done, outcome completed and reason "root cause found", the session name is "[Done] look into it", the reply contains "root cause found", and the task-done signal was emitted exactly once with the lead's session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "completing a task without merging moves it to done without a card"`

#### Scenario: Closing a task moves it to Done without a card

- **WHEN** the same setup is used with task name "drop it" and `set_stage` is called with `stage: "done"`, `outcome: "closed"` and `reason: "fixed elsewhere"`
- **THEN** no `confirm` call was made
- **AND** the saved task state has stage done, outcome closed and reason "fixed elsewhere", the session name is "[Closed] drop it", the reply contains "fixed elsewhere", and the task-done signal was emitted exactly once with the lead's session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "closing a task without merging moves it to done without a card"`

#### Scenario: A closed pull request may be left behind

- **WHEN** the same setup is used but the fake `gh` reports the branch's pull request in state CLOSED, once with `outcome: "completed"` and once, in a fresh worktree, with `outcome: "closed"`
- **THEN** the saved task state has stage done and outcome completed in the first, and stage done and outcome closed in the second
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "a task whose pull request is closed can be completed or closed"`
