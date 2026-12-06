# Proposal

## Why

The New thread surface lets the user start a thread in the folder itself ("Local") or in a fresh git worktree made from it ("Worktree"). It always starts on Local, so a thread edits the user's main checkout unless they remember to switch. The user wants threads isolated by default, with Local still one click away.

Worktree only works in git repositories. The app does not currently tell the renderer whether a folder is a git repository, so a Worktree default would make every new thread in a plain folder fail with a git error.

## What Changes

- The New thread surface selects Worktree by default when the chosen folder is a git repository.
- The user can still click Local. That choice applies to the thread being started; the next New thread surface starts on Worktree again.
- For a folder that is not a git repository, the surface selects Local and the Worktree button is disabled, so a thread cannot be started there in Worktree mode.
- Changing the folder in the New thread folder picker updates the selection to match the new folder (Worktree for git folders, Local for non-git folders).
- The desktop state sent to the renderer reports, for each folder, whether it is a git repository.

Out of scope:

- The Fork dialog keeps its current Local default.
- A git repository with no commits still shows Worktree; starting a worktree there keeps failing with the existing error.
- No setting and no remembered last choice.

## Capabilities

### New Capabilities

- `new-thread-environment`: Which environment (Local folder or git worktree) the New thread surface selects by default and offers for a given folder.

### Modified Capabilities

(none)

## Impact

- `apps/desktop/contracts/desktop-state.ts`: `WorkspaceRecord` gains a git repository flag.
- `apps/desktop/electron/application/app-store-utils.ts`: workspace records fill the flag from the worktree catalog.
- `apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx` and `new-thread-view.tsx`: default and disabled state of the environment toggle.
- Tests: new `apps/desktop/tests/unit/workspace-records.spec.ts` and `apps/desktop/tests/core/new-thread-environment.spec.ts`; existing tests and fixtures that build `WorkspaceRecord` objects or start threads in git folders without choosing an environment are updated.
