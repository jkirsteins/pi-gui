## MODIFIED Requirements

### Requirement: Task state is sent only when the conversation does not hold the current one

Before a run, the lifecycle plugin SHALL read the conversation from the session (`buildSessionProjection()`), so a restart changes nothing. It SHALL send the Task state message only when the newest `lifecycle-task-state` message there differs from the current block, or when there is none. A model request whose messages hold no Task state message, such as a retry after a compaction, SHALL get the current block right after the compaction summary, without saving it.

#### Scenario: Unchanged Task state sends nothing, and a conversation without it gets it again

- **WHEN** a lead runs at stage discuss, then at stage design, then again at stage design with no change, and its conversation keeps the Task state messages it was sent
- **THEN** the first two runs each send a `lifecycle-task-state` message and the third run sends none
- **AND WHEN** the plugin is loaded again on the same conversation (a restart) and runs, it sends no `lifecycle-task-state` message
- **AND WHEN** the conversation is then replaced by only a compaction summary (the Task state message was compacted away) and the lead runs, it sends a `lifecycle-task-state` message equal to the latest one sent before the compaction (the one with `- Stage: design`)

#### Scenario: An overflow retry gets the current Task state again

- **WHEN** the `pi` CLI with the lifecycle plugin and a local fake provider runs a lead in a temporary task worktree at stage discuss, then runs it again with no change, and the fake provider answers the second run's first request with a context overflow error, so pi compacts away the first run's Task state message and retries, and a user steer is queued while pi compacts
- **THEN** pi reports the compaction with `willRetry` true, the provider gets exactly 3 requests, and the third (the retry) contains both the queued steer and `# Task state` with `- Stage: discuss`
