## ADDED Requirements

### Requirement: A discuss lead without a task name is tagged Discuss

When a lead thread's task is in discuss and has no task name, the system SHALL put "[Discuss] " in front of the thread's current name at each run, once, and SHALL leave a thread with no name unchanged. Once the task has a name, the lead SHALL be named by stage and task as before.

#### Scenario: The tag goes in front of the current name

- **WHEN** a lead thread in a task worktree whose task state is stage discuss with no task name, and whose session name is "New thread", starts a run, then starts a second run
- **THEN** after the first run its session name is "[Discuss] New thread", and after the second run it is still "[Discuss] New thread" and the name was set only once
- **AND** when its session name is then set to "Shape the intake" and it starts a run, the name becomes "[Discuss] Shape the intake"
- **AND** when the lead then calls `set_stage` with `stage: "discuss"` and `task_name: "Fix x"`, the name becomes "[Discuss] Fix x"
- **AND** a second lead in the same kind of task whose session has no name starts a run, and its session name is never set
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/discuss-title.test.ts "a discuss lead without a task name is tagged Discuss in front of its title"`
