## ADDED Requirements

### Requirement: A worker or helper pill carries the model mark of its provider

Each `PillView` SHALL have an optional `model_mark`: `Claude`, `Openai` or `Generic`. A worker or helper pill (from the lead's `task_threads`, not the lead's own) SHALL get the mark of its `provider` with the desktop's map: "anthropic" and "claude-bridge" give `Claude`, "openai" and "openai-codex" give `Openai`, others give `Generic`. Without `provider` it SHALL get none. Lead, Workflow and `workflow_threads` pills SHALL get none.

#### Scenario: Worker and helper pills get the mark of their provider, leads and workflow pills get none

- **WHEN** the desktop sends a snapshot with lead L (`task_threads`: L "Lead" provider "claude-bridge"; D "Designer" provider "anthropic"; B "PR Babysitter" provider "claude-bridge"; I "Implementer" provider "openai"; R "Reviewer" provider "openai-codex"; H "Check docs" provider "openrouter"; O "Old helper" with no provider; `workflow_threads`: L "Workflow" provider "claude-bridge"; S1 "TASK-9.1" provider "claude-bridge"), the members with `task_lead` L, and a subtask lead S1 with `workflow_thread` L and `task_threads`: S1 "Lead" provider "claude-bridge"; I1 "Implementer" provider "openai-codex", and a workflow thread F with no `task_threads` and `workflow_threads`: F "Workflow" provider "claude-bridge"; S2 "TASK-9.2" provider "openai"
- **AND** the user opens L, then opens S1 with `OpenThread`, then opens F with `OpenThread`
- **THEN** with L open, the pills L, D, B, I, R, H, O, S1 have the marks: none, `Claude`, `Claude`, `Openai`, `Openai`, `Generic`, none, none
- **AND** with S1 open, the pills "Workflow", "Lead", "Implementer" have the marks: none, none, `Openai`
- **AND** with F open, the pills "Workflow", "TASK-9.2" have the marks: none, none
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads worker_and_helper_pills_get_the_model_mark_of_their_provider`
