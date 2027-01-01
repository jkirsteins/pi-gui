## MODIFIED Requirements

### Requirement: The change must validate

The system SHALL refuse to start building when `openspec validate <change> --strict` fails, or when the change does not exist. It SHALL also refuse a change that has no scenarios, unless the change is marked as having no specs and its proposal says why. The mark is OpenSpec's `skip_specs: true`. The reason is the text under the `## No specs` heading of `proposal.md`.

#### Scenario: Validation failure is reported

- **WHEN** OpenSpec's strict validation fails
- **THEN** the gate fails and repeats OpenSpec's message

#### Scenario: Missing or empty change

- **WHEN** the change folder does not exist, or it has no scenarios and is not marked as having no specs
- **THEN** the gate fails

#### Scenario: A change without specs that says why

- **WHEN** a change is marked as having no specs and its proposal gives the reason
- **THEN** the gate passes without any scenario

#### Scenario: A change without specs that does not say why

- **WHEN** a change is marked as having no specs and its proposal gives no reason
- **THEN** the gate fails and asks for the reason in `proposal.md`

## ADDED Requirements

### Requirement: The approval request says that a change has no specs

For a change marked as having no specs, the request to approve the design SHALL say that the change has no specs and no checks, and SHALL show the reason. It SHALL show no acceptance criteria.

#### Scenario: Approving a change without specs

- **WHEN** the user is asked to approve a change that is marked as having no specs
- **THEN** the request says that the change has no specs and shows the reason from the proposal
- **AND** it lists no acceptance criteria

### Requirement: The design check keeps specs to product behaviour

One-off work is work that is done once and changes no product behaviour, such as a release or a documentation edit. The independent design check SHALL refuse one-off work that is written as a requirement or a scenario. It SHALL refuse a change to product behaviour that no scenario covers, also in a change marked as having no specs. It SHALL NOT ask for a scenario for one-off work.

#### Scenario: One-off work written as a scenario

- **WHEN** the independent design check runs
- **THEN** it asks whether a new or reworded scenario, or its requirement, describes one-off work instead of lasting product behaviour

#### Scenario: A behaviour change without a scenario

- **WHEN** the independent design check runs
- **THEN** it asks whether a scenario covers every change to product behaviour, and says that a reason for having no specs does not excuse one
- **AND** it says that one-off work needs no scenario
