## Why

A lifecycle thread can file an epic and show the "Run TASK-X as a workflow?" card straight from discuss. The epic then skips the discuss step that cuts scope and confirms intent. The thread also keeps its first-minutes state. The real case: the thread "Session Boundary Error Resume" pivoted into epic TASK-470. It still has the title "[Discuss] Session Boundary Error Resume", and its Intent tab shows the first message under "Not confirmed yet.".

## What Changes

- In a lifecycle task worktree, the lifecycle plugin blocks `propose_epic_plan` until the task state holds a confirmed `understanding`. The block message says how to confirm one.
- `set_stage` with `stage: "discuss"` while in discuss, with `task_name` and `understanding`, shows the usual "Does this capture what you want?" card. A yes stores the understanding and the task name. The stage stays discuss, so the thread does not move to design.
- A lead thread that pi-gui says runs a workflow is named by its task name without a stage tag (for example "TASK-470: Epic X"). The name updates after the confirmation and right after an approved plan card.
- The Intent tab needs no change: it already shows the task state's `understanding`.
- The lead's instructions say: an epic goes through the discuss confirmation before it is filed, sliced and run.

Not changing: how subtask leads run, the board, the plan card's content, threads outside the lifecycle, and the Intent tab code.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `epic-workflow`: the plan tool is blocked in a lifecycle thread without a confirmed understanding.
- `task-stages`: the understanding can be confirmed in discuss without leaving it, and a workflow thread's name has no stage tag.
- `role-instructions`: the lead confirms an epic's understanding before the workflow plan.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts`: `tool_call` and `tool_result` handlers, `setStage`, `nameLead`.
- `plugins/lifecycle/prompts/lead.md`.
- `plugins/lifecycle/test/support/harness.ts` and new tests.
- No change in `apps/desktop`.
