## Why

In the Backlog view, choosing a repository from the repository picker can fail to stick. The view jumps back to the default repository.

The view holds two repository lists. The picker fetches a fresh list each time it opens. The rest of the view and the sidebar use a cached list. The cached list is reread only when the workspaces change or the window regains focus. When a repository gets a backlog after the cached list loaded, the picker offers it, but the cached list still says it has no backlog. A guard in the view then resets the choice.

## What Changes

- `useBacklogRepositories` becomes the only holder of the repository list. It exposes a refresh that asks main for the list with or without counts. Every result replaces the same list.
- Opening the repository picker asks that hook to refresh with counts. The picker, the selection guard and the sidebar all read the one list.
- The picker's own copy of the list and its own fetch in `backlog-view.tsx` are removed.
- Accepted cost: after a refresh without counts (for example on window refocus), the picker can show no counts until the next open fetches them again.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `backlog-viewer`: the picker, the view and the sidebar share one repository list, so a repository whose backlog appeared after the list loaded can be chosen.

## Impact

- `apps/desktop/src/features/backlog/use-backlog-data.ts`: `useBacklogRepositories` returns a `refresh(counts)` function.
- `apps/desktop/src/features/backlog/use-backlog-integration.tsx`: passes the refresh function to `BacklogView`.
- `apps/desktop/src/features/backlog/backlog-view.tsx`: drops `pickerRepositories` and its fetch; `openPicker` calls the refresh with counts.
- `apps/desktop/tests/core/backlog-viewer.spec.ts`: one new test.
- No change in main, the IPC contract or main's count cache.
