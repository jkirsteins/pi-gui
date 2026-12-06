## ADDED Requirements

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
