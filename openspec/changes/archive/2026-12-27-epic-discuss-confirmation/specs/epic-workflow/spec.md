## ADDED Requirements

### Requirement: A lifecycle thread confirms an understanding before the plan card

Where the task lifecycle is active, the lifecycle plugin SHALL block `propose_epic_plan` while the task state has no `understanding`. The reason SHALL say to confirm one first with `set_stage` and `stage: "discuss"`. A blocked call shows no card and stores nothing. Outside the lifecycle, or with an `understanding`, the call SHALL NOT be blocked.

#### Scenario: The plan tool is blocked until the understanding is confirmed

- **WHEN** the lifecycle plugin's `tool_call` handlers get a `propose_epic_plan` call from a lead in a task worktree whose task state is stage discuss with no `understanding`, then the same call after the task state gains an `understanding`, then the same call in a git checkout that is not a task worktree
- **THEN** the first call gets `block: true` with a reason that contains `set_stage`, `"discuss"` and `understanding`; the second and third calls are not blocked
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/epic-confirmation.test.ts "the plan tool is blocked until the understanding is confirmed"`
