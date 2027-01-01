## MODIFIED Requirements

### Requirement: The build gate needs something to check

The system SHALL refuse to leave the build stage when the task's change folder does not exist, or when the change has no scenarios and is not marked as having no specs.

#### Scenario: Missing or empty change

- **WHEN** the build gate runs for a change name that has no folder, or for a change that has no scenarios and is not marked as having no specs
- **THEN** the gate fails and says the change does not exist or has no scenarios

#### Scenario: A change without specs leaves build

- **WHEN** the build gate runs for an approved change that is marked as having no specs, and everything is pushed
- **THEN** the gate passes
