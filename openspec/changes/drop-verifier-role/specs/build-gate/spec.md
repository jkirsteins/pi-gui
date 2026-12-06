## MODIFIED Requirements

### Requirement: The approved spec is pinned

The system SHALL record a fingerprint of the change's delta specs when the user approves the design, and SHALL refuse to leave the build stage when the specs no longer match it. Files of the change outside its delta specs SHALL NOT affect the fingerprint. Edits that only add, remove or change whitespace, including blank lines and line breaks, SHALL NOT affect the fingerprint. Any change to the words of a delta spec SHALL change it.

#### Scenario: A check is weakened after approval

- **WHEN** a scenario's "Verified by" command is edited after the design was approved
- **THEN** the build gate fails and says the specs changed after approval
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "build fails when the spec changed after the design was approved"`

#### Scenario: Ticking off tasks does not break the approval

- **WHEN** the change's tasks file is edited after approval
- **THEN** the fingerprint is unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "the spec fingerprint ignores files outside the delta specs"`

#### Scenario: Formatting the spec does not break the approval

- **WHEN** after approval a delta spec gets a blank line after every heading, trailing spaces, and one sentence wrapped onto two lines, as a formatter would do
- **THEN** the fingerprint is unchanged and the build gate does not say the specs changed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "the spec fingerprint ignores whitespace and blank lines"`

#### Scenario: A wording change still breaks the approval

- **WHEN** after approval one word in a scenario's THEN line is replaced
- **THEN** the fingerprint changes and the build gate says the specs changed after approval
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "the spec fingerprint changes when a scenario's wording changes"`
