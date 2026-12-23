# review-gate Specification

## Purpose

Defines when review is finished and when a task is done, so review cannot loop without end and a task is closed only when its pull request is merged.

## Requirements

### Requirement: Review is clear when no blocking finding is open

The system SHALL keep review findings in the review log in the lifecycle's task folder, one per line, and SHALL treat review as clear only when a review log exists and no line of the form `- [ ] BLOCKING` remains. Notes never block.

#### Scenario: Open blocking finding

- **WHEN** the review log has an unchecked BLOCKING line, or no review log exists
- **THEN** review is not clear, and an open finding is quoted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "review is clear only when no blocking finding is open"`

### Requirement: Done means merged

The system SHALL treat a task as done only when its pull request is merged.

#### Scenario: Open pull request

- **WHEN** the pull request's state is OPEN
- **THEN** the task cannot be marked done, and when the state is MERGED it can
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "a task is done only when its pull request is merged"`

### Requirement: Blocking findings are recognised however they are written

The system SHALL count any unchecked list item whose label is BLOCKING as an open blocking finding, whatever the bullet character, checkbox spacing, letter case or emphasis, and SHALL NOT count checked items or notes.

#### Scenario: Decorated blocking line

- **WHEN** the review log has a line such as `- [ ] **BLOCKING**: x` or `* [ ] blocking - x`
- **THEN** review is not clear
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "a blocking finding counts as open however the line is decorated"`

#### Scenario: Closed findings and notes

- **WHEN** every BLOCKING line is checked and the only unchecked line is a NOTE
- **THEN** review is clear
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "closed blocking findings and notes do not block"`

### Requirement: The pull request is a draft until review is finished

The system SHALL let a task enter the review stage only while its pull request is a draft, and SHALL let it enter the monitor stage only when its pull request is no longer a draft. A pull request whose draft state cannot be read SHALL fail both checks. Each failure SHALL name the command that fixes it.

#### Scenario: Review starts on a draft

- **WHEN** the review stage gate runs with everything pushed and the pull request open and a draft
- **THEN** the gate passes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "review can start while the pull request is a draft"`

#### Scenario: Review cannot start on a ready pull request

- **WHEN** the review stage gate runs with everything pushed and the pull request open but not a draft
- **THEN** the gate fails, and the failure says the pull request must stay a draft until review is finished and names `gh pr ready --undo`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "review cannot start while the pull request is marked ready"`

#### Scenario: Monitor cannot start on a draft

- **WHEN** the monitor stage gate runs with review clear, everything pushed and the pull request open but still a draft
- **THEN** the gate fails, and the failure names `gh pr ready`
- **AND** with the same state and the pull request not a draft, the gate passes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "monitor can start only when the pull request is marked ready"`

#### Scenario: Unreadable draft state

- **WHEN** the review or monitor stage gate runs and the pull request JSON has no boolean `isDraft`
- **THEN** both gates fail
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "an unreadable draft state fails the review and monitor gates"`

### Requirement: Monitor needs the approved contract

The system SHALL refuse to enter the monitor stage while a Spec task's delta specs do not match the fingerprint the user approved. It SHALL read the change from `openspec/changes/<name>/`, or, when that folder is gone after the archive commit, from the newest `openspec/changes/archive/<date>-<name>/`. The failure SHALL name `amend_contract`. A task with no approved fingerprint SHALL skip this check.

#### Scenario: Changed specs block monitor, archived specs do not

- **WHEN** the design of a Spec task with the change `x` is approved through `set_stage` with stage build, the task is set to review with review clear, and its work is committed and pushed to a pull request that is open and not a draft
- **AND** the lead calls `set_stage` with stage monitor four times: after one word in `x`'s delta spec was changed and pushed; after that word was restored and the folder `openspec/changes/x/` was deleted and pushed; after the folder was restored as `openspec/changes/archive/2026-01-01-x/` with that one word changed again, and pushed; and after the word was restored in the archived folder and pushed
- **THEN** the first call is refused, names `amend_contract`, and leaves the stage at review
- **AND** the second call is refused, says the change `x` was not found, and leaves the stage at review
- **AND** the third call is refused, names `amend_contract`, and leaves the stage at review
- **AND** the fourth call passes and moves the task to monitor
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-monitor.test.ts "set_stage monitor refuses specs that differ from the approved ones, also after archiving"`

### Requirement: Monitor runs every check on the final code

Before a Spec task enters the monitor stage, the system SHALL run the check of every scenario of the change, skipping a command that passed on the same code by the rule of the build gate. A command shared by several scenarios SHALL run once. The gate SHALL fail when a check fails, naming the scenario and showing the output. A Plan task SHALL run no checks.

#### Scenario: A code change since the pr gate runs every check again

- **WHEN** in a clean, pushed worktree the pr gate passes for a change `x` whose two scenarios share one check and a third scenario has another check
- **AND** a review fix commits a change to a file under `src/`, it is pushed, the review log is cleared and the pull request is marked ready
- **AND** the monitor gate runs
- **THEN** each of the two check commands ran exactly once in the monitor gate, the gate passes, and the ledger has a passing entry for each command with the new tree hash of HEAD
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "monitor runs every check again after the code changed"`

#### Scenario: An unchanged scenario whose check now fails blocks monitor

- **WHEN** in a clean, pushed worktree the pr gate passes for a change `x` whose scenario "still holds" has the check `grep -q ok src/a.ts`
- **AND** a review fix that does not touch the specs commits `src/a.ts` without the word `ok`, it is pushed, the review log is cleared and the pull request is marked ready
- **AND** the monitor gate runs
- **THEN** the gate fails, names the scenario "still holds" and shows the check's command
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "monitor refuses when an unchanged scenario's check now fails"`

### Requirement: A merged pull request ends a task from review or pr

When a task is in review or pr and its pull request is merged, `set_stage` with `stage: "done"` and no outcome SHALL be accepted, and the task SHALL end as a merged task ends from monitor. When the pull request is not merged, the call SHALL be refused with the message used before this change. Every other stage move SHALL keep its rules.

#### Scenario: Pull request merged during review or pr

- **WHEN** a task with linked backlog task TASK-77 is in review, or in pr, `gh pr view` reports the pull request as MERGED, and the lead calls `set_stage` with `stage: "done"`, a summary and no outcome
- **THEN** the Done card is shown, and after the user approves it the stage is done with no outcome, the lead's title starts with `[Merged]`, `mcp__backlog__task_edit` is called with `id: "TASK-77"` and `status: "Done"`, and the `pi-gui:task-done` event is emitted once with the lead's session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-early-merge.test.ts "a task in review or pr whose pull request is merged ends as merged"`

#### Scenario: Pull request not merged

- **WHEN** a task is in review and `gh pr view` reports the pull request as OPEN, or as CLOSED, or fails with `no pull requests found`, and the lead calls `set_stage` with `stage: "done"`, a summary and no outcome
- **THEN** the reply is exactly `Cannot go from review to done: the next stage is monitor.`, no card is shown, no backlog tool is called, no `pi-gui:task-done` event is emitted, and the task state is unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-early-merge.test.ts "a task in review whose pull request is not merged is still refused done"`
