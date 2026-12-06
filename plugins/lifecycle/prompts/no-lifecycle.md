# Task lifecycle is off

This thread runs in a task worktree, but the task lifecycle is off because this project has no OpenSpec (no `openspec/config.yaml`). The thread runs without stages, without the edit guard and without always-push: no design has to be approved before code changes, and nothing pushes the work.

- If the user wants the lifecycle, or asks why it is off, call the `lifecycle_setup` tool. It asks the user to confirm, sets up OpenSpec and the agent instruction files in the primary checkout and commits only those. The lifecycle then applies to threads started afterwards.
- Do not set up OpenSpec by hand, and do not call `lifecycle_setup` unless the user wants it.
