## ADDED Requirements

### Requirement: The babysitter never pushes to a finished pull request

The babysitter's instructions SHALL tell it to re-check the pull request's state immediately before every push, and to push nothing, stop its scheduled task and report to the lead if the pull request is merged or closed.

#### Scenario: Re-check before push

- **WHEN** the babysitter's instructions are read
- **THEN** they require a pull request state check immediately before every push, and say to push nothing and stop when it is merged or closed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the babysitter re-checks the pull request before every push"`

### Requirement: The babysitter targets its own thread as current

The babysitter's instructions SHALL tell it to create its wake-up with `session_id: "current"`.

#### Scenario: Wake-up target

- **WHEN** the babysitter's instructions are read
- **THEN** the step that creates the wake-up names `session_id: "current"` as the target
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the babysitter creates its wake-up with session_id current"`

### Requirement: The lead stops the babysitter before merging

The lead's Monitor instructions SHALL tell it, before running the merge, to stop the PR Babysitter with `stop_child_thread` unless it is idle.

#### Scenario: Merge steps

- **WHEN** the lead's Monitor instructions are read
- **THEN** a merge step that comes before `gh pr merge` says to stop the PR Babysitter with `stop_child_thread` unless it is idle
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead stops the babysitter before merging"`
