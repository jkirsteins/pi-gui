# review-gate Specification

## Purpose

Defines when review is finished and when a task is done, so review cannot loop without end and a task is closed only when its pull request is merged.

## Requirements

### Requirement: Review is clear when no blocking finding is open

The system SHALL keep review findings in `.pi/task/review-log.md`, one per line, and SHALL treat review as clear only when a review log exists and no line of the form `- [ ] BLOCKING` remains. Notes never block.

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
