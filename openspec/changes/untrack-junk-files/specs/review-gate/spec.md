# Spec Delta

## MODIFIED Requirements

### Requirement: Review is clear when no blocking finding is open

The system SHALL keep review findings in the review log in the lifecycle's task folder, one per line, and SHALL treat review as clear only when a review log exists and no line of the form `- [ ] BLOCKING` remains. Notes never block.

#### Scenario: Open blocking finding

- **WHEN** the review log has an unchecked BLOCKING line, or no review log exists
- **THEN** review is not clear, and an open finding is quoted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "review is clear only when no blocking finding is open"`
