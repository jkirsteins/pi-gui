## ADDED Requirements

### Requirement: Task state goes as a message and the system prompt stays the same

The lifecycle plugin SHALL NOT put the Task state block in a task thread's system prompt. It SHALL send the block, with unchanged content, as a custom message (`customType` `lifecycle-task-state`, `display` false) from `before_agent_start` with `deliverAs: "nextTurn"`, so it joins the run that starts. The rules every role gets SHALL say that Task state reaches the thread as messages and that the newest one is in force.

#### Scenario: A stage change or a new worker keeps the system prompt and sends the new Task state

- **WHEN** a lead in a task at stage discuss with no workers runs `before_agent_start`; then the stage changes to design and the lead runs again; then a designer worker with session id `designer-session` is recorded and the lead runs a third time
- **THEN** the three system prompts are identical byte for byte, contain no `# Task state` heading, and contain "Task state reaches this thread as messages" and "The newest Task state message is in force"
- **AND** each run sends one `lifecycle-task-state` message with `display` false and `deliverAs: "nextTurn"`: the first contains `- Stage: discuss`, the second contains `- Stage: design`, and the third differs from the second
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-task-state-message.test.ts "a stage change or a new worker keeps the system prompt and sends the new Task state"`

### Requirement: Task state is sent only when the conversation does not hold the current one

Before a run, the lifecycle plugin SHALL read the conversation from the session (`buildSessionProjection()`), so a restart changes nothing. It SHALL send the Task state message only when the newest `lifecycle-task-state` message there differs from the current block, or when there is none. A model request whose messages hold no Task state message, such as a retry after a compaction, SHALL get the current block right after the compaction summary, without saving it.

#### Scenario: Unchanged Task state sends nothing, and a conversation without it gets it again

- **WHEN** a lead runs at stage discuss, then at stage design, then again at stage design with no change, and its conversation keeps the Task state messages it was sent
- **THEN** the first two runs each send a `lifecycle-task-state` message and the third run sends none
- **AND WHEN** the plugin is loaded again on the same conversation (a restart) and runs, it sends no `lifecycle-task-state` message
- **AND WHEN** the conversation is then replaced by only a compaction summary (the Task state message was compacted away) and the lead runs, it sends a `lifecycle-task-state` message equal to the first one
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-task-state-message.test.ts "Task state is sent again only when the conversation does not hold the current one"`

#### Scenario: An overflow retry gets the current Task state again

- **WHEN** the `pi` CLI with the lifecycle plugin and a local fake provider runs a lead in a temporary task worktree at stage discuss, then runs it again with no change, and the fake provider answers the second run's first request with a context overflow error, so pi compacts away the first run's Task state message and retries, and a user steer is queued while pi compacts
- **THEN** pi reports the compaction with `willRetry` true, the provider gets exactly 3 requests, and the third (the retry) contains both the queued steer and `# Task state` with `- Stage: discuss`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-task-state-overflow.test.ts "an overflow retry gets the current Task state again"`

### Requirement: A real claude-bridge thread keeps its cache across a stage change

In a real claude-bridge thread that runs the lifecycle plugin, the first turn of the run after a stage change SHALL read at least 80% of its prompt tokens from the cache, and the model SHALL see the new stage.

#### Scenario: The run after a stage change reads the conversation from cache

- **WHEN** the live script starts a lead thread in a temporary task worktree at stage discuss with the `pi` CLI, the claude-bridge and the lifecycle plugin on `claude-bridge/claude-haiku-5-5`, sends the source of `plugins/lifecycle/extensions/lifecycle.ts` and asks for "OK", then sets the stage to design and asks on the same session for the stage in the newest Task state
- **THEN** the second run has exactly one assistant turn, a `lifecycle-task-state` message with `- Stage: design` comes between the second user message and that turn, the turn has no error, its text contains "design", and its `cacheRead / (input + cacheRead + cacheWrite)` is at least 0.8
- **Verified by:** `node plugins/lifecycle/test/live/task-state-cache.live.mjs`
