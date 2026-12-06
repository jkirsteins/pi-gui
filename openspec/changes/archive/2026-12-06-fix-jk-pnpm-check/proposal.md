# Proposal

## Why

`pnpm check` fails on base branch `jk` (backlog TASK-77). Every task branch merges `jk`, so every pull request inherits a red check, and the failures grow with each merge: Prettier flagged 2 files when the task was filed and flags 6 now.

## What Changes

- Format the 6 files Prettier flags on `jk` (checked at 63cee2a6):
  - `apps/desktop/src/features/threads/thread-groups.ts`
  - `apps/desktop/tests/core/new-thread-project-picker.spec.ts`
  - `apps/desktop/tests/core/sidebar-child-activity.spec.ts`
  - `apps/desktop/tests/unit/thread-groups.spec.ts`
  - `openspec/changes/archive/2026-12-06-new-thread-picker-add-folder/design.md`
  - `openspec/changes/archive/2026-12-06-parent-thread-child-activity/design.md`
- Make `apps/desktop/tests/core/new-thread-project-picker.spec.ts` import the open-dialog stubs through `../helpers/electron-app` instead of `../helpers/native-input`, as the existing entrypoint guard test requires.
- No product behavior changes.

## Capabilities

### New Capabilities

- `repo-checks`: the repository's own check suite (`pnpm check`) passes on the base branch, including formatting and the desktop test entrypoint guard.

### Modified Capabilities

None.

## Impact

- Test and formatting changes only, in the files listed above.
- Any change to these files must also pass `pnpm format:check` and keep its current behavior.
- Preventing this from happening again (running `pnpm check` in CI on pull requests into `jk`) is TASK-35 and TASK-38, not this change.
