# worktree-removal Specification

## Purpose

Lets the user remove a worktree that pi-gui created from the app, so its folder is deleted from disk and it leaves the sidebar, including when the project it was made from is no longer in the app.

In these requirements, an "orphan worktree" is a worktree pi-gui created from a project that the user has since removed from the app (with "Remove", which deletes no files). The sidebar shows such a worktree as its own folder row, and that row's menu offers "Remove worktree".

## Requirements

### Requirement: An orphan worktree can be removed

Choosing "Remove worktree" on an orphan worktree's folder row and confirming SHALL remove the git worktree from disk and remove its folder row and workspace from the app, without an error. It SHALL leave the project's folder and git repository on disk in place, and afterwards the app SHALL NOT have the removed worktree or the removed project selected.

#### Scenario: Removing a worktree from an orphan worktree row removes it from disk and the app

- **WHEN** a git project is added, a thread is started in the Worktree environment of the project, the project is removed with "Remove", and the user chooses "Remove worktree" on the worktree's own folder row and confirms
- **THEN** no alert is shown under that row and the app state's `lastError` is empty
- **AND** the worktree's folder no longer exists on disk and `git worktree list` in the project no longer lists it
- **AND** the worktree's folder row is gone and the app state has no workspace for the worktree's path
- **AND** the project's folder still exists on disk and is still a git repository
- **AND** the app state's selected workspace is neither the removed worktree's nor the removed project's
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/worktrees.spec.ts -g "removing a worktree from an orphan worktree row removes it from disk and the app"`
