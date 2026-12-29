## Why

New thread hid the "Lifecycle" and "Freeform" buttons wherever Lifecycle could not run. A hidden button hides an option: the user could not see that Freeform exists, or why Lifecycle was missing.

The rule also read "the lifecycle is on" from a project's runtime, which the desktop loads only when its own window shows that project. Until then the answer was "off". The phone therefore got no choice for any project the desktop window had not shown since its last start, which after a restart is every project.

Found by the user on 2026-12-29. No backlog task is linked; the user asked for this change directly.

## What Changes

- **Both buttons always show.** New thread on the desktop always shows "Lifecycle" and "Freeform". "Lifecycle" is disabled where it cannot run, "Freeform" is then pressed, and the group's tooltip says why.
- **A runtime that is not loaded counts as on.** Lifecycle is blocked only for Local, for a project without OpenSpec, and when a loaded runtime has the lifecycle off.
- **The phone shows both rows.** The New thread sheet always shows "Where" and "Process". A row that cannot be changed is disabled and has a line with the reason.

Not changing: the remote protocol, the Rust core, what a start sends, and what marks a worktree Freeform.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `thread-process`: the choice rule and what New thread shows.

## Impact

- `apps/desktop/contracts/new-thread.ts`: `lifecycleBlock` replaces `showsProcessChoice`.
- `apps/desktop/src/features/threads`: the buttons and their disabled state.
- `apps/desktop/electron/remote`: `offers_process` and the check of a phone's start use the same rule.
- `apps/ios/Pi/Views/NewThreadSheet.swift`: both rows always show.
