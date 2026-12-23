## ADDED Requirements

### Requirement: The demo has a task lead that runs a workflow, and its row holds both lists

The demo SHALL have a task lead "Plan the docs site" that also runs a workflow. Its pill row SHALL show the core's combined `pills`: its own pills, then its subtask lead pills, on the one sideways-scrolling line of the existing pill row.

#### Scenario: The combined row opens a worker read-only and a subtask lead with its own pills

- **WHEN** the user taps "Try demo" and opens "Plan the docs site"
- **THEN** the pills "Lead", "Designer" and "TASK-40.1" show in that order on one line above the composer field, only "Lead" is selected, and no pill is labelled "Workflow"
- **WHEN** the user taps the "Designer" pill
- **THEN** within 10 seconds only "Designer" is selected, the "Lead" and "TASK-40.1" pills still show, the "Chat with Lead" button shows, and the composer field does not exist
- **WHEN** the user taps the "TASK-40.1" pill
- **THEN** within 10 seconds the composer field shows, that thread's pill is labelled "Lead" and is selected, and the "Designer" pill of "Plan the docs site" does not exist
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testLeadThatRunsAWorkflowShowsBothListsInOneRow`
