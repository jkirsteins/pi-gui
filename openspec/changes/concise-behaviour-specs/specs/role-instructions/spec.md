## ADDED Requirements

### Requirement: The designer writes specs as concise behavioural contracts

The designer's instructions SHALL tell it to write specs as durable, concise behavioural contracts, not as descriptions of automated tests.

#### Scenario: The writing rules in the designer's instructions

- **WHEN** a designer gets its instructions
- **THEN** they ask for one observable behaviour per requirement, one coherent case per scenario, and AND only to extend the line before it
- **AND** they tell it to avoid arbitrary fixture values, exhaustive input permutations, internal call assertions and test commands, and to give exact limits only for real product or protocol constraints
- **AND** they tell it to define shared constraints once, to keep important edge cases without their test mechanics, and to prefer the smallest unambiguous specification
- **AND** they tell it to amend the underlying contract when it fixes a bug, not to append a regression test description

## MODIFIED Requirements

### Requirement: The designer writes a minimum contract in simplified technical English

The designer's instructions SHALL tell it to add no scenario for behaviour that is already covered or for a guard nobody asked for, and to give each behaviour one test. They SHALL tell it to write everything it produces in simplified technical English. This covers the proposal, the design, the tasks, and the specs and their scenarios.

#### Scenario: The writing rules in the designer's instructions

- **WHEN** a designer gets its instructions
- **THEN** they limit it to scenarios and tests that the change needs
- **AND** they ask for simplified technical English in everything it writes
