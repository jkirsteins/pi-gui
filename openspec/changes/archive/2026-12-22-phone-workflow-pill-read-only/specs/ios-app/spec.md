## MODIFIED Requirements

### Requirement: The thread screen shows pill rows and a read-only box for workers

The thread screen SHALL draw the core's `pills` as a row of buttons above the composer, with the selected pill marked. A tap SHALL open that thread. For `read_only`, the screen SHALL draw its notice and one button with its `button` label that opens its `target`, in place of the composer. A list row SHALL draw rolled-up running as a grey spinner. The demo SHALL have a workflow "Run epic TASK-30" whose subtask lead has a designer and a running implementer, all three with `workflow_thread`.

#### Scenario: Workflow pills open the subtask lead, a worker pill is read-only, and Chat with Lead returns

- **WHEN** the user taps "Try demo"
- **THEN** the thread list shows "Run epic TASK-30" with the mark "Running in subthreads", and no row for `demo-5`, `demo-6` or `demo-7`
- **WHEN** the user opens "Run epic TASK-30"
- **THEN** the pills "Workflow" and "TASK-30.1" show in that order above the composer field, only "Workflow" is selected, and the "TASK-30.1" pill has the value `running-rolled-up`
- **WHEN** the user taps the "TASK-30.1" pill
- **THEN** within 10 seconds the pills `pill-demo-8` "Workflow", `pill-demo-5` "Lead", `pill-demo-6` "Designer" and `pill-demo-7` "Implementer" show in that order on one line (the same vertical centre) above the notice, only "Lead" is selected, the "Implementer" pill has the value `running`, the notice "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary." and the "Chat with Workflow" button show, and neither the composer field nor a "Chat with Lead" button exists
- **WHEN** the user taps the "Designer" pill
- **THEN** within 10 seconds only "Designer" is selected, `pill-demo-8` "Workflow" is still the leftmost pill, the same notice and the "Chat with Workflow" button show, and neither the composer field nor a "Chat with Lead" button exists
- **WHEN** the user taps the "Implementer" pill
- **THEN** within 10 seconds only "Implementer" is selected, `pill-demo-8` "Workflow" is still the leftmost pill, the same notice and the "Chat with Workflow" button show, and neither the composer field nor a "Chat with Lead" button exists
- **WHEN** the user taps the "Workflow" pill
- **THEN** within 10 seconds the composer field shows, `pill-demo-8` is labelled "Workflow" and is selected, `pill-demo-5` is labelled "TASK-30.1", and the notice does not exist
- **WHEN** the user taps the "TASK-30.1" pill and then "Chat with Workflow"
- **THEN** within 10 seconds the composer field shows, `pill-demo-8` is selected, and the notice does not exist
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testTaskPillsAndReadOnlyWorker`

### Requirement: The demo has a task lead that runs a workflow, and its row holds both lists

The demo SHALL have a task lead "Plan the docs site" that also runs a workflow. Its pill row SHALL show the core's combined `pills`: its own pills, then its subtask lead pills, on the one sideways-scrolling line of the existing pill row. Its subtask lead SHALL show the "Workflow" pill of "Plan the docs site" first and SHALL be read-only.

#### Scenario: The combined row opens a worker read-only and a subtask lead with its own pills

- **WHEN** the user taps "Try demo" and opens "Plan the docs site"
- **THEN** the pills "Lead", "Designer" and "TASK-40.1" show in that order on one line above the composer field, only "Lead" is selected, and no pill is labelled "Workflow"
- **WHEN** the user taps the "Designer" pill
- **THEN** within 10 seconds only "Designer" is selected, the "Lead" and "TASK-40.1" pills still show, the "Chat with Lead" button shows, and the composer field does not exist
- **WHEN** the user taps the "TASK-40.1" pill
- **THEN** within 10 seconds the "Chat with Workflow" button shows, the composer field does not exist, `pill-demo-14` is labelled "Lead" and is selected, `pill-demo-12` is labelled "Workflow" and lies left of it on the same line, and the "Designer" pill of "Plan the docs site" does not exist
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testLeadThatRunsAWorkflowShowsBothListsInOneRow`
