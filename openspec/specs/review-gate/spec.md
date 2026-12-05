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
