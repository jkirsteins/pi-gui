## ADDED Requirements

### Requirement: A lead waiting on CI is named CI

While a task is in the monitor stage and its pull request is open with at least one check pending and no check failed, the system SHALL name the lead thread "[CI] <task>". A ready pull request SHALL keep the name "[Ready] <task>". Otherwise in monitor the name SHALL be "[Merge] <task>". Other stages SHALL ignore the CI state.

#### Scenario: The extension names a lead waiting on CI when its turn settles

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree whose task state is in the monitor stage with task name "ship it", the session holds the lead role, and a fake `gh` script first on `PATH` prints an open, non-draft, mergeable pull request with one check in progress; then `session_start` and `agent_settled` are fired; then the fake `gh` prints the same pull request with that check failed and `agent_settled` is fired; then it prints it with that check successful and `agent_settled` is fired
- **THEN** after the first `agent_settled` the session name is "[CI] ship it" and the stored task state has `ciPending` true
- **AND** after the second the session name is "[Merge] ship it" and `ciPending` is false
- **AND** after the third the session name is "[Ready] ship it"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-ready.test.ts "a lead turn settling in monitor names a lead waiting on CI"`

### Requirement: Checks-pending rule

A pull request SHALL count as waiting on CI when it is open, at least one check is pending, and no check failed. A pending check is a check run not COMPLETED, or a commit status PENDING or EXPECTED. A failed check is a completed check run with a conclusion other than SUCCESS, NEUTRAL or SKIPPED, or a commit status FAILURE or ERROR. Draft and mergeable state SHALL NOT matter.

#### Scenario: What counts as waiting on CI

- **WHEN** the checks-pending rule is given pull request JSON from `gh pr view --json number,state,isDraft,mergeable,statusCheckRollup`
- **THEN** it is pending for each of: open with one check run in status IN_PROGRESS and an empty conclusion; open with one check run in status QUEUED; open with one successful check run and one in progress; open with one commit status in state PENDING; open with one commit status in state EXPECTED; an open draft with one check in progress
- **AND** it is not pending for each of: open with no checks; open with only successful checks; open with one failed check run and one in progress; open with one commit status in state ERROR and one check in progress; open with one commit status in state FAILURE and one check in progress; state CLOSED with one check in progress; state MERGED with one check in progress; JSON that does not parse
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "checks pending rule"`
