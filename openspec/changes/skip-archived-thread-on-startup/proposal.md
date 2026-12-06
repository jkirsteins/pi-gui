# Proposal

## Why

When pi-gui starts, it reopens the thread that was selected when the app last saved its UI state, even if that thread has been archived since. Seen on 2026-12-06: every thread in the sidebar was archived, yet the main pane showed the archived lead thread "[Done] Done stage pill" from a task worktree.

The cause is `resolveSelectedSessionIdFromCatalog` in `apps/desktop/electron/application/app-store.ts`. It keeps the saved thread whenever it still exists in the catalog and never looks at `archivedAt`. Its "first thread in the workspace" fallback does not skip archived threads either. A thread can be archived while it is selected when an agent archives it (`archiveIdleSession` deliberately leaves the selection alone), or when a user is viewing a thread from the Archived section.

## What Changes

- At startup, if the saved thread is archived, the app opens the New thread screen of that thread's project instead. For a thread in a task worktree, that is the project the worktree belongs to (the same place archiving a finished task already goes).
- An open (not archived) saved thread is still reopened at startup, as today.
- When the app falls back from a missing preferred thread to "the first thread in the workspace", it skips archived threads and selects nothing if every thread there is archived.
- Opening an archived thread on purpose from the Archived section still works while the app is running. Only the startup restore and the fallback change.

## Capabilities

### New Capabilities

- `startup-thread-selection`: which thread, if any, the app shows when it starts, and how it falls back when the preferred thread cannot be used.

### Modified Capabilities

None.

## Impact

- `apps/desktop/electron/application/app-store.ts` (startup in `initialize`, `resolveSelectedSessionIdFromCatalog`)
- New `apps/desktop/electron/workspace/startup-selection.ts` holding the selection rules as plain functions
- New `apps/desktop/tests/unit/startup-selection.spec.ts`
- `apps/desktop/tests/core/reopen-state.spec.ts` (new test)
