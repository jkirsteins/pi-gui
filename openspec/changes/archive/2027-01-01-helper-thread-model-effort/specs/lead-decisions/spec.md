## MODIFIED Requirements

### Requirement: Each decision type has a subtitle that says what it covers

The Lead decisions settings page and the thread's Decisions control SHALL show, under each type's label, the same one-sentence subtitle that says what the type covers. Both SHALL take it from one list.

#### Scenario: Each decision type shows the same subtitle in Settings and in the Decisions control

- **WHEN** in the desktop app a project has a task lead thread, and the user opens the Lead decisions settings page and then the thread's Decisions control
- **THEN** on both, each of the nine rows shows exactly this subtitle under its label:
  - `question`: "Every question that fits no other row here."
  - `backlog`: "Whether to file a backlog task, and what to do with findings outside the task."
  - `understanding`: "What you want: the lead's questions before a design, and whether its summary matches."
  - `design`: "Approving a design before the build, and changes to a running workflow's plan."
  - `amendment`: "Changes to an approved design during review."
  - `worker_model`: "Moving a worker, such as the reviewer, to another model, or starting a helper on a chosen model or effort."
  - `waive_checks`: "Running no more tests on this computer for a task. GitHub CI still runs them."
  - `merge`: "Approving a task's pull request for the merge queue."
  - `done`: "Marking a task done, or ending it without a merge."
