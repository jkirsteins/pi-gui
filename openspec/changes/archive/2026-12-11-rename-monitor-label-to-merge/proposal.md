## Why

The sixth task stage (id `monitor`) is shown to the user as "Monitor". In this stage the pull request is already ready for review, and the real work is getting it merged: fixing CI, resolving conflicts with `jk`, and merging when the user says so. "Monitor" sounds passive and hides that work. The user wants the stage to read "Merge".

## What Changes

- The visible label of the stage `monitor` becomes "Merge": the lead thread title `[Merge] <task>`, the sidebar stage badge, the "Stage: Merge" banner above the composer, and the lifecycle message that names the stage.
- The sidebar reads old saved titles `[Monitor] <task>` as the Merge stage and draws a "Merge" badge for them. Existing threads need no rename.
- The lead's prompt names the section `## Merge` instead of `## Monitor`, and says that the stage id for `set_stage` stays `monitor`. The workflow lead's prompt refers to the "Merge section".
- Unchanged: the internal stage id `monitor` (`STAGES`, task state files, the `set_stage` enum, gates), the labels "Ready", "Merged", "Done" and "Closed", and all stage behaviour.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-stages`: the lead in stage `monitor` is named "[Merge] <task>" when its pull request is not ready; the stage id stays `monitor`.
- `sidebar-stage-badge`: `[Merge]` and old `[Monitor]` titles are shown with a "Merge" badge.
- `role-instructions`: the lead's stage section is called Merge and names the `monitor` id.

## Impact

- `plugins/lifecycle/src/stages.ts` (label map).
- `apps/desktop/src/features/threads/stage-title.ts` (title parser and `ThreadStage` type).
- `plugins/lifecycle/prompts/lead.md`, `plugins/lifecycle/prompts/workflow-lead.md`.
- Tests that assert the old label: `plugins/lifecycle/test/roles.test.ts`, `merge-ready.test.ts`, `lifecycle-merge-ready.test.ts`, `prompts.test.ts`, `apps/desktop/tests/unit/stage-title.spec.ts`, `apps/desktop/tests/core/sidebar-stage-badge.spec.ts`.
- No data migration. Running tasks keep `stage: "monitor"` in `.pi/task/state.json`.
