## ADDED Requirements

### Requirement: The phone gets no working stage for a workflow thread

The projected summary of a thread that runs an epic workflow SHALL have a `stage` only when the thread's title stage is Done, Merged or Closed. The phone projection and the desktop sidebar SHALL use the same function for this rule.

#### Scenario: A workflow thread is projected without a working stage

- **WHEN** the projection is built from a state with a workflow thread, its subtask lead titled "[Build] TASK-9.1: First", and a thread titled "[Discuss] Plain" that runs no workflow; once with the workflow thread titled "[Discuss] Epic", once with that title and one merged pull request in its session, and once with the title "[Done] Epic"
- **THEN** the workflow thread's summary has the title "Epic" each time, and no `stage`, no `stage` and the stage "done" in this order
- **AND** each time the subtask lead has the stage "build" and the plain thread has the stage "discuss"
