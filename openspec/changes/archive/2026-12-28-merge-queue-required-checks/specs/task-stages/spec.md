## ADDED Requirements

### Requirement: Which checks are required

The required checks SHALL be the ones GitHub requires for the pull request's base branch, from classic branch protection and from rulesets. A reported check SHALL count as required when GitHub marks it `isRequired` for the pull request. A required name with no such check SHALL count as a pending required check, also when another app reported a check of that name.

#### Scenario: Required checks come from every source, and a missing one is pending

- **WHEN** the rule is given answers whose base branch requires "build" only through rulesets, only through `branchProtectionRule`, only through `refUpdateRule`, and through all three; each once with "build" passed and required, once with no check reported, and once with a passed "build" whose `isRequired` is false; and an answer of two pages whose second page holds a failed required check
- **THEN** in each of the four sources the first is ready with one check in all, and the second and third are not ready, pending, with "build" named as missing
- **AND** the two-page answer is not ready and names the check of the second page as failed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "required checks come from every source, and a missing one is pending"`

## MODIFIED Requirements

### Requirement: Merge readiness rule

A pull request SHALL count as ready to merge when it is open, not a draft, and every required check has finished as success, neutral or skipped. Optional checks, `mergeable` and `mergeStateStatus` SHALL NOT change the result. With no required check the checks count as passed. When the answer cannot be read, the pull request SHALL NOT be ready. The merge queue, the ready state and the waiting-on-CI mark SHALL use this one rule.

#### Scenario: What counts as ready to merge

- **WHEN** the readiness rule is given the checks answer for a pull request (`gh api graphql`: state, draft, mergeable, the base branch's required checks, and the head commit's checks with `isRequired`)
- **THEN** it is ready for an open pull request that is not a draft with: no required check and no check; no required check and one failed commit status; no required check and one check in progress; one successful, one neutral and one skipped required check; a passed required check with a failed and a running optional check; and a passed required check with mergeable CONFLICTING, UNKNOWN or absent
- **AND** it is not ready for each of: a draft; state CLOSED; state MERGED; one failed required check; one required check still in progress; one required commit status in state PENDING; JSON that does not parse; an answer with no pull request; an open pull request with no base branch
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "pull request readiness"`

### Requirement: Merge readiness is re-checked in monitor

The system SHALL find the pull request with `gh pr view` and read its required checks with one `gh api graphql` query, each time a lead turn settles in the monitor stage. It SHALL treat a failed command as not ready. When only the query fails, a pull request that `gh pr view` shows open and not a draft SHALL still count as open, so an approved merge can join the merge queue. The system SHALL NOT run the check in any other stage.

#### Scenario: Readiness is refreshed only in monitor

- **WHEN** the refresh is run with a fake command runner, once in the monitor stage with a ready pull request, once in the monitor stage with `gh` exiting non-zero, once in the monitor stage with only the query exiting non-zero, and once in the review stage
- **THEN** the first stores ready in the task state, returns the name "[Ready] <task>", and called `gh api graphql` once with the pull request's owner, name and number; the second stores not ready and returns "[Merge] <task>"; the third does the same and returns `open` true; the fourth never calls `gh` and returns "[Review] <task>"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "merge readiness is refreshed only in monitor"`

#### Scenario: The extension renames the lead when its turn settles

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree whose task state is in the monitor stage with task name "ship it", the session holds the lead role, and a fake `gh` script placed first on `PATH` prints a ready pull request; then `session_start` and `agent_settled` are fired; then the fake `gh` is switched to print a draft pull request and `agent_settled` is fired again
- **THEN** after the first `agent_settled` the session name is "[Ready] ship it"
- **AND** after the second it is "[Merge] ship it"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-ready.test.ts "a lead turn settling in monitor renames the lead by readiness"`

### Requirement: A lead waiting on CI is named CI

While a task is in the monitor stage and its pull request is open with at least one required check pending and no required check failed, the system SHALL name the lead thread "[CI] <task>". A ready pull request SHALL keep the name "[Ready] <task>". Otherwise in monitor the name SHALL be "[Merge] <task>". Other stages SHALL ignore the CI state.

#### Scenario: The extension names a lead waiting on CI when its turn settles

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree whose task state is in the monitor stage with task name "ship it", the session holds the lead role, and a fake `gh` script first on `PATH` prints an open, non-draft, mergeable pull request with one required check in progress and one failed optional check; then `session_start` and `agent_settled` are fired; then the fake `gh` prints the same pull request with that check failed and `agent_settled` is fired; then it prints it with that check successful and `agent_settled` is fired
- **THEN** after the first `agent_settled` the session name is "[CI] ship it" and the stored task state has `ciPending` true
- **AND** after the second the session name is "[Merge] ship it" and `ciPending` is false
- **AND** after the third the session name is "[Ready] ship it"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-ready.test.ts "a lead turn settling in monitor names a lead waiting on CI"`

### Requirement: Checks-pending rule

A pull request SHALL count as waiting on CI when it is open, at least one required check is pending, and no required check failed. A pending check is a check run not COMPLETED, a commit status PENDING or EXPECTED, or a required check GitHub has not reported. Optional checks SHALL NOT matter. A failed check is a completed check run with a conclusion other than SUCCESS, NEUTRAL or SKIPPED, or a commit status FAILURE or ERROR. Draft and mergeable state SHALL NOT matter.

#### Scenario: What counts as waiting on CI

- **WHEN** the checks-pending rule is given the checks answer for a pull request, in which every check is required unless said otherwise
- **THEN** it is pending for each of: open with one check run in status IN_PROGRESS and an empty conclusion; open with one check run in status QUEUED; open with one successful check run and one in progress; open with one commit status in state PENDING; open with one commit status in state EXPECTED; an open draft with one check in progress; open with one required check not reported; open with one check in progress and one failed optional check
- **AND** it is not pending for each of: open with no checks and none required; open with only an optional check in progress; open with only successful checks; open with one failed check run and one in progress; open with one commit status in state ERROR and one check in progress; open with one commit status in state FAILURE and one check in progress; state CLOSED with one check in progress; state MERGED with one check in progress; JSON that does not parse
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "checks pending rule"`
