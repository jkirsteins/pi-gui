## MODIFIED Requirements

### Requirement: An independent check judges the amendment before the card

Before the card, the system SHALL put the amendment and the approved contract to a fresh model with a fixed checklist. It SHALL ask the design check's questions about checks, outcomes and scenarios that read as tests. It SHALL also ask whether each added or changed scenario serves the proposal, and whether one repeats an approved scenario with a weaker check. When the check does not pass, the system SHALL show no card, run no check, change nothing, and give the lead the findings.

#### Scenario: A failed amendment check shows no card

- **WHEN** the independent check of an amendment fails
- **THEN** the amendment is refused and the lead gets the findings
- **AND** no card is shown, no scenario check runs and the task state stays the same

#### Scenario: The check judges the amendment against the approved contract

- **WHEN** the independent check of an amendment runs
- **THEN** it sees the proposal, the approved scenarios with their checks, and the changes
- **AND** it asks whether an added or changed scenario is outside the proposal, repeats an approved one with a weaker check, or reads as a test
