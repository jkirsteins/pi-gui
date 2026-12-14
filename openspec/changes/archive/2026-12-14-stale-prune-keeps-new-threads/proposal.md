## Why

A thread started while pi-gui still runs its startup refresh keeps the title "New thread" forever. The user saw this on the TASK-281 epic workflow thread.

The cause is a race in the main process. A state refresh reads the session list, then waits for the slow worktree scan. A thread started in that window adds its session and its pending auto-title. When the old refresh resumes, it prunes all per-session state of every session missing from its old list. That deletes the new thread's state and aborts its title. The title result is then dropped.

## What Changes

- A prune keeps the per-session state of every session that the app created after the prune's session list was read. That covers the pending auto-title, the subscription, drafts, attachments and the other per-session maps.
- A thread started during a slow refresh gets its generated title.
- Core e2e tests get two test-mode hooks: one holds the startup refresh after it reads the session list, and one counts pending auto-titles.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `thread-auto-title`: a new requirement that a thread started during a running refresh still gets its generated title.

## Impact

- `apps/desktop/electron/application/app-store.ts`: `refreshStateNow`, `pruneStaleSessionSubscriptions`, the three `seedSession` callbacks, a new store option and a test-only count method.
- `apps/desktop/electron/main.ts`: the test hooks.
- New test: `apps/desktop/tests/core/stale-prune-auto-title.spec.ts`.
- Out of scope: retrying titles lost for other reasons, renaming threads already affected, the speed of the startup worktree scan, moving title generation out of main.
