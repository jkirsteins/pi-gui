## Why

Ideas should be capturable in every project. Until now the backlog tools were connected only in projects that already had a Backlog.md backlog; elsewhere an idea given to a thread was not kept anywhere. Backlog.md's server offers no tools in an uninitialised project and does not notice a backlog created later until it is restarted, so a prompt alone cannot fix this.

## What Changes

- In a project without a backlog, threads are told so and get a `backlog_init` tool. It asks the user to confirm, creates the backlog (auto-commit on, no remote operations), commits only the backlog folder, and reconnects the backlog server so its tools appear.
- A folder that is not a git repository can have a backlog too.
- A backlog created while a thread is open is picked up on that thread's next turn.

## Capabilities

### New Capabilities

- `backlog-setup`: detecting and creating a project's backlog.

### Modified Capabilities

## Impact

- `plugins/lifecycle` only: a new tool, a new prompt, and backlog detection moved into its own module.
