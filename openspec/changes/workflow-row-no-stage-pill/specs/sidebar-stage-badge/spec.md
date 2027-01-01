## ADDED Requirements

### Requirement: A workflow row shows no working stage

The sidebar row of a thread that runs an epic workflow SHALL show a stage badge only when the thread's title stage is Done, Merged or Closed. This SHALL also hold when the thread's session lists a merged pull request and when its task is in the merge queue: such a row shows neither "Merged" nor "Queued" for that reason. The row's title SHALL not show the stage tag. Other rows SHALL keep their stage badge, also the rows of the workflow's subtask leads.

#### Scenario: A running workflow row shows only Workflow

- **WHEN** the real Electron app shows a workflow thread titled "[Discuss] Running epic", a workflow thread titled "[Done] Ended epic", and a thread titled "[Discuss] Plain lead" that runs no workflow
- **THEN** the "Running epic" row shows the "Workflow" pill and no stage badge, and its title text is exactly "Running epic"
- **AND** the "Ended epic" row shows the "Workflow" pill and the stage badge "Done"
- **AND** the "Plain lead" row shows the stage badge "Discuss"
