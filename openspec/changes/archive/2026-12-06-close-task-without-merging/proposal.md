# Proposal

## Why

Sometimes the user decides to drop a task without merging anything, for example because the problem was fixed elsewhere. Today the lead cannot reach Done without a merged pull request, so such a task stays stuck at its last stage forever: it looks unfinished in the sidebar, its workers are not stood down, and the app never offers to archive it.

## What Changes

- `set_stage` accepts `stage: "done"` with `outcome: "closed"` and a `reason`, from any stage. This skips the merged-pull-request gate. Instead it refuses while the task's pull request is open or merged, and then asks the user to confirm in a card that shows the reason. Nothing moves without that confirmation.
- The task state records the outcome. Moving the task back to an earlier stage clears it.
- The lead thread of a closed task is named `[Closed] <task>`. The sidebar shows it as a "Done" pill in the theme's error (red) color instead of the success (green) color.
- A closed task is Done in every other respect: the app stands down the lead's workers and schedules, and the lead offers to archive the task with the same card as a merged task.
- A lead thread at Done (merged or closed) no longer shows the orange "waiting for your answer" mark in the sidebar. The open archive card is not a question that blocks work.
- The lead's instructions say when and how to close a task without merging.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `task-stages`: a task can move to Done with the outcome "closed" after the user confirms; the lead is named `[Closed] <task>`.
- `sidebar-stage-badge`: `[Closed]` titles are parsed and drawn as a red "Done" pill.
- `sidebar-child-activity`: rows at Done or Closed never show the waiting mark.
- `task-archive`: the archive offer is also made for a closed task, and its row shows no waiting mark.
- `role-instructions`: the lead is told how to close a task without merging.

## Impact

- `plugins/lifecycle`: `extensions/lifecycle.ts` (`set_stage`), `src/state.ts`, `src/roles.ts`, `src/gates.ts`, `prompts/lead.md`, tests under `plugins/lifecycle/test/`.
- `apps/desktop`: `src/features/threads/stage-title.ts`, `src/features/threads/sidebar.tsx`, `src/features/threads/thread-groups.ts`, `src/styles/sidebar.css`, unit and core e2e tests.
