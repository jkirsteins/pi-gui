## Why

The lifecycle plugin adds a `# Task state` block (stage, task, kind, change or plan file, worktree, primary checkout, workers, workflow thread, base branch) to the end of every task thread's system prompt, on every run. When the stage changes or a worker is added, the system prompt changes. The prompt cache matches a byte-exact prefix, so the next run writes the whole conversation to the cache again.

Across 244 lead threads on Claude models, the first turn after a successful `set_stage` wrote a median 58k tokens to cache and read 17k. Other run starts wrote 1.2k and read 82k. Through the claude-bridge the model does see the new prompt (the bridge re-imports the history into a new Claude Code session), so this is a cost fix, not a correctness fix.

This is TASK-423.3, a subtask of TASK-423 (cut lifecycle token cost).

## What Changes

- The lifecycle plugin no longer puts the `# Task state` block in the system prompt. The rest of the system prompt it adds stays as it is.
- Before a run, the plugin compares the current Task state block with the newest Task state message in the thread's conversation (the session branch as the model sees it, after compaction). When they differ, or the conversation holds none, the plugin adds the block as a hidden custom message (`customType` `lifecycle-task-state`) to the run. When they are equal, it adds nothing.
- The rules every role gets (`prompts/always.md`) say that Task state reaches the thread as messages and that the newest one is in force.
- A live check runs two `pi` runs on one session through the claude-bridge with a stage change in between, and fails unless the second run reads most of the conversation from cache and the model names the new stage.

Not changing: what Task state contains, the role prompts (other than the always.md wording), the claude-bridge, and the cache TTL (TASK-423.6). Other content that changes the system prompt at most once per thread (role assignment, setup sections, backlog created mid-thread, the designer's confirmed understanding, the epic workflow section) stays as it is.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-state`: a new requirement that the system prompt stays the same when Task state changes and Task state goes as a message, one that the message is sent only when the conversation does not hold the current Task state, and one for the live cache check.
- `task-workers`: the workers are listed in the Task state message, not a system prompt section.
- `task-kind`: the kind lines are checked in the Task state message.
- `epic-workflow`: the workflow lead's `Workflow thread` line is checked in the Task state message.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts` (`before_agent_start`).
- `plugins/lifecycle/prompts/always.md`.
- `plugins/lifecycle/test/support/harness.ts` and the tests that read Task state lines from the system prompt.
- A new live script `plugins/lifecycle/test/live/task-state-cache.live.mjs`. It spends a small amount of real Claude subscription tokens through the claude-bridge (Haiku 5.5, about 45k cached tokens).
