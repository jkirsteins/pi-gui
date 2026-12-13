## ADDED Requirements

### Requirement: A helper gets the helper instructions

The system SHALL add the helper instructions (`plugins/lifecycle/prompts/helper.md`) to every turn of a helper thread in a task, after the shared rules. A helper turn SHALL NOT get the "Brief problem" section. The helper instructions SHALL tell the helper to do what its parent thread asked, to report back to its parent thread, to change nothing in the task, to use folders outside the worktree for scratch files, and to start no threads.

#### Scenario: A helper turn gets the helper instructions

- **WHEN** a helper thread in a task worktree starts a turn
- **THEN** its system prompt contains the full text of `plugins/lifecycle/prompts/helper.md` and does not contain "# Brief problem"; and that file contains "Do what your parent thread asked", "Report back to your parent thread", "Change nothing in this task", "outside the worktree" and "Do not start other threads"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-helpers.test.ts "a helper turn gets the helper instructions and no brief problem"`

### Requirement: The shared rules point to helper threads

The rules shown to every role (`plugins/lifecycle/prompts/always.md`) SHALL say that a helper thread edits nothing in the worktree. They SHALL tell threads to start a helper thread with `create_child_thread` and a prompt without a `Role:` header for research or a second opinion, and never to run other agent CLIs such as `codex` or `claude` through bash.

#### Scenario: The helper rule in the shared rules

- **WHEN** `plugins/lifecycle/prompts/always.md` is read
- **THEN** it contains "A helper thread edits nothing in this worktree.", "helper thread", "create_child_thread", "`Role:`", "`codex`", "`claude`" and "through bash"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the shared rules point to helper threads and forbid other agent CLIs through bash"`
