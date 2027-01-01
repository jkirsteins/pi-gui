## ADDED Requirements

### Requirement: The amendment check keeps one-off work out of specs

The independent check of an amendment SHALL refuse an added or changed scenario that describes one-off work instead of lasting product behaviour.

#### Scenario: One-off work added in review

- **WHEN** the independent check of an amendment runs
- **THEN** it asks whether an added or changed scenario, or its requirement, describes one-off work instead of lasting product behaviour

### Requirement: A change without specs can be amended

`amend_contract` SHALL accept a change that is marked as having no specs, under the same rules as any other change.

#### Scenario: The review bar of a change without specs changes in review

- **WHEN** the review bar of an approved change without specs is edited in review, and the lead amends the contract
- **THEN** the user is asked to approve the edit, and a yes records it
