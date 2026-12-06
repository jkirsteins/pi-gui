# Design

## Context

Startup in `AppStore.initialize` (`apps/desktop/electron/application/app-store.ts`, around line 2251) calls `refreshState` with the persisted `selectedWorkspaceId` / `selectedSessionId`, then hydrates whatever ended up selected. `refreshState` resolves the thread with `resolveSelectedSessionIdFromCatalog` (module function near line 5155), which returns the preferred id if it exists in the workspace and otherwise the workspace's first catalog thread, never checking `archivedAt`.

Archiving through the UI already moves the selection (`selectionAfterArchiving`, `selectionAfterArchivingFamily` in `apps/desktop/electron/workspace/`). Archives made by agents (`archiveIdleSession`) intentionally leave the selection alone, and a user may be viewing an archived thread from the Archived section. In both cases the archived thread is saved as selected and comes back at the next start.

## Decisions

1. **Rules live in a small pure module.** Add `apps/desktop/electron/workspace/startup-selection.ts` and move `resolveSelectedSessionIdFromCatalog` there (exported), next to a new function that computes the startup selection. Both take plain data, so the unit tests can call them without Electron. `app-store.ts` imports them.

2. **Startup check uses the built workspace records.** The startup function takes the saved selection plus the workspace records that `refreshState` builds (they already carry `kind`, `rootWorkspaceId` and each session's `archivedAt`). It returns either the unchanged selection or `{ selectedWorkspaceId: <root project id>, selectedSessionId: "", activeView: "new-thread" }`, the same shape `selectionAfterArchivingFamily` returns. In `initialize`, after the first `refreshState` and before `restoredSessionRef` is computed, apply this result (a second `refreshState` with the new selection) only when it differs. The archived thread is then never hydrated or marked as awaiting selection.

3. **Only startup goes to the New thread screen.** While the app is running, a preferred thread that exists is kept even if archived, so opening an archived thread from the Archived section keeps working. The fallback (preferred thread missing) skips archived threads everywhere, because picking an archived thread nobody asked for is never right.

4. **Root project for worktree threads.** Matches what archiving a finished task does: the user lands on the project in the sidebar, not on a hidden worktree workspace.

## Risks

- A second `refreshState` at startup costs one extra catalog read, only when the saved thread is archived. Acceptable.
- Saved UI state is rewritten with the new selection on the next persist, which is the desired effect.
