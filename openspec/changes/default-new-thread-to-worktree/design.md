# Design

## Context

- The New thread toggle lives in `apps/desktop/src/features/threads/new-thread-view.tsx` (`NewThreadComposerFooter`). Its state is `environment` in `apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx`, initialised to `"local"` and reset to `"local"` in four places: initial state, `resetSurface`, after a successful `startThread`, and when no folder exists.
- On start, main runs `git worktree add` from the folder when `environment === "worktree"` (`apps/desktop/electron/workspace/app-store-worktree.ts`, `startThread`). For a non-git folder this fails inside `resolveRepositoryRoot` (`git rev-parse --show-toplevel` exits 128, confirmed in a spike).
- `GitWorktreeManager.refreshWorktrees` writes a `kind: "primary"` catalog row with the folder's own `workspaceId` for every folder git accepts, including a subfolder of a repository and a git worktree the user opened as a folder. For a non-git folder it throws before writing, and `syncAndListWorktrees` swallows the error, so that folder has no rows. Worktree rows are refreshed at startup and when a folder is added (`refreshWorktrees: true`).
- `buildWorkspaceRecords` (`apps/desktop/electron/application/app-store-utils.ts`) already receives every worktree catalog entry when building `WorkspaceRecord`s, so it can derive git status with no new git calls.
- `startThreadFromSurface` in `apps/desktop/tests/helpers/electron-app.ts` always clicks Local or Worktree explicitly, so tests that go through it keep their behaviour. Tests that click "Start thread" themselves in a git folder will now get a worktree.

## Goals / Non-Goals

**Goals:**

- Worktree is the default for git folders, and Local is one click away.
- A non-git folder can never be started in Worktree mode from the New thread surface.

**Non-Goals:**

- The Fork dialog default (`apps/desktop/src/features/conversation/fork-modal.tsx`) stays Local.
- No setting and no persisted last choice.
- No extra main-process validation that rejects `environment: "worktree"` for non-git folders; the renderer prevents it and the existing git error remains the fallback.
- Repositories with no commits are not detected.

## Decisions

1. **Add `isGitRepository: boolean` to `WorkspaceRecord`, required.** `buildWorkspaceRecords` sets it to `true` for worktree folders (`kind: "worktree"`) and, for other folders, to whether any catalog entry has `kind === "primary"` and `workspaceId` equal to that folder's id. A required field makes the compiler flag every fixture that builds a `WorkspaceRecord`, so none silently default to the wrong value. Alternative considered: a separate IPC call that inspects git on demand. Rejected because it adds an async round trip and a loading state to the New thread surface, and the catalog already holds the answer.

2. **Keep the user's choice as state, derive what is shown.** The controller keeps `environment` as the user's choice, starting at and resetting to `"worktree"` in every place that resets it to `"local"` today. The value shown and sent to `startThread` is `"local"` when the selected root folder is not a git repository, otherwise the stored choice. The Worktree button gets `disabled` when the folder is not a git repository. This makes the folder-picker scenario hold without an effect that watches the picker. Alternative considered: resetting the choice in an effect when the folder changes. Rejected because it adds an effect and a render with a stale value for no user-visible gain.

3. **Tests.** Unit coverage of `buildWorkspaceRecords` goes in a new `apps/desktop/tests/unit/workspace-records.spec.ts`. End-to-end behaviour goes in a new `apps/desktop/tests/core/new-thread-environment.spec.ts` using `makeGitWorkspace` and `makeWorkspace` from the test helpers and asserting through `getDesktopState` (which folder the new session belongs to, and its `kind`) plus the visible button state (`aria-pressed` or the `new-thread__environment--active` class, and `disabled`).

## Risks / Trade-offs

- [A folder that becomes a git repository after it was added still reads as non-git until the next worktree refresh, for example a restart.] Acceptable: the user sees Worktree disabled, not an error.
- [Existing core tests that start threads in git folders by clicking "Start thread" directly now create worktrees.] The implementer runs the full core suite and makes those tests choose Local explicitly where they depend on the folder itself.
- [The Fork dialog and the New thread surface now have different defaults.] Accepted as out of scope; recorded here so it is a known difference.
