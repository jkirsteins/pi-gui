## ADDED Requirements

### Requirement: The design check rejects scenarios that read as tests

The independent design check SHALL fail a new or reworded scenario that reads as a test description, and a regression scenario that stands in for an amended rule. The failure SHALL name the scenario and the reason. Exact product or protocol values, important edge cases and scenarios that the main specs already hold unchanged SHALL NOT fail for this.

#### Scenario: The check asks about test descriptions

- **WHEN** the independent design check runs
- **THEN** it asks about arbitrary fixture values, listed input variants, assertions on internal calls or code structure, and unrelated cases joined with AND
- **AND** it asks whether a regression scenario stands in for an amended rule
- **AND** it says that exact product or protocol values and important edge cases pass

#### Scenario: A change carries old scenarios along

- **WHEN** a change repeats an unchanged scenario from the main specs next to new and reworded ones
- **THEN** the check is told to judge the new and the reworded scenarios
- **AND** the unchanged scenario is not among them
