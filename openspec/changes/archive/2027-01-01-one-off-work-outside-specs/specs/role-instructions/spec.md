## ADDED Requirements

### Requirement: The instructions make one-off work a task

The agents' instructions SHALL treat one-off work as a task in `tasks.md`, never as a requirement or a scenario. They SHALL say how a change is marked as having no specs, and that every change to product behaviour still needs a scenario.

#### Scenario: One-off work in the instructions

- **WHEN** the agents of a task get their instructions
- **THEN** all are told that one-off work is a task and not a scenario
- **AND** the designer is told how to mark a change without specs and to give the reason
- **AND** the implementer is told to do such tasks and report their results
- **AND** the lead is told to tell the user about a change without specs and its reason, and the reviewer is told that such tasks are part of done
