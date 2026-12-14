## ADDED Requirements

### Requirement: The plan amendment card carries the plan change as a tab

In a Plan task, the `amend_contract` card SHALL have exactly one tab, "Changes". Its markdown SHALL be the card's message. Its outline SHALL have two groups without items: "Why it changes" with the reason as its text, and "Plan" with the plan's `diff` block as its text and a `change` whose `before` and `after` are the approved plan and the current plan, both without their `## Review fix round` sections. The message SHALL stay as it is.

#### Scenario: The plan change as a Changes tab

- **WHEN** a Plan task's plan is approved through `set_stage` with stage build, the task is set to review, the designer replaces the line under "## Approach" and appends a section "## Review fix round 1", and the lead calls `amend_contract` with the reason "Shard the files"
- **THEN** the card has exactly one tab, labelled "Changes", whose markdown equals the card's message
- **AND** its outline's groups are "Why it changes" with the text "Shard the files", and "Plan" with a `diff` block as its text that has the old line after "-" and the new line after "+"
- **AND** the group "Plan" has a `change` whose `before` contains the old line and whose `after` contains the new line, and neither of them contains "Review fix round"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-amend.test.ts "a Plan task amendment card carries the plan change as a Changes tab"`
