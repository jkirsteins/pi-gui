## ADDED Requirements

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
