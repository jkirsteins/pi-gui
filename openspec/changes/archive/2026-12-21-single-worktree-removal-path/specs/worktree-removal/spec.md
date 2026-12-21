## ADDED Requirements

### Requirement: One function removes every worktree

pi-gui SHALL run `git worktree remove` in exactly one place: the function `removeAppWorktree` in `apps/desktop/electron/platform/worktrees/worktree-manager.ts`. Thread archive, the startup sweep, the manual "Remove worktree" action and the rollback of a failed worktree thread start SHALL all remove their worktree by calling it.

#### Scenario: Only removeAppWorktree runs git worktree remove

- **WHEN** the guard test scans every non-test `.ts`, `.tsx`, `.js`, `.mjs` and `.cjs` file under `apps/desktop/electron`, `packages` and `plugins` for a `git worktree remove` call, written either as the argument pair `"worktree", "remove"` (also across lines) or as the text `worktree remove` outside a comment
- **THEN** it finds exactly one call
- **AND** that call is inside the body of `removeAppWorktree` in `worktree-manager.ts`
- **AND** the same scan over a temporary copy of `worktree-manager.ts` with a second `runGit(["-C", repo, "worktree", "remove", path])` added outside `removeAppWorktree` fails
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/worktree-removal-guard.spec.ts -g "only removeAppWorktree runs git worktree remove"`

### Requirement: A removed worktree's threads stay under its project

When `removeAppWorktree` has removed a worktree folder, it SHALL record on the folder's saved workspace entry, if there is one, the path of the project the worktree was made from. The entry and its threads SHALL stay in the catalog. The sidebar SHALL list the entry's threads under that project, read-only, and SHALL NOT show the entry as a top-level folder row. This SHALL hold after a restart and without the worktree tracking file.

#### Scenario: Removing a worktree under its project keeps its threads under the project, also after a restart

- **WHEN** a git project is added, a thread is started in its Worktree environment, the grouping is "workspace", and the app's `removeWorktree` call (`window.piApp.removeWorktree`) runs for the worktree with the project's workspace id
- **AND** the call is made directly because the sidebar has no "Remove worktree" action for a worktree whose project is in the app: the action exists only on an orphan worktree's own folder row, and it makes this same call
- **THEN** the worktree's folder no longer exists on disk and its `pi/*` branch no longer exists in the project
- **AND** the app state still has the workspace for the worktree's path, with kind `worktree`, `rootWorkspaceId` equal to the project's workspace id and `worktreeRemoved` true, and it still has the thread
- **AND** the sidebar has no top-level folder row for the worktree
- **AND** after the app is closed and launched again with the same user data, the same three checks hold
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/worktrees.spec.ts -g "removing a worktree under its project keeps its threads under the project, also after a restart"`

#### Scenario: An archived owner's removed worktree stays under its project without the tracking file

- **WHEN** a git project is added, a thread is started in its Worktree environment, the thread is archived, and the worktree folder is gone
- **AND** a second git project whose folder has the same name (so the same slug) is added, so the startup pass for old leftovers cannot tie the entry
- **AND** the app is closed, `tracked-worktrees.json` and its backup `tracked-worktrees.json.bak` are deleted from the user data folder, and the app is launched again
- **THEN** the app state has the workspace for the worktree's path, with kind `worktree`, `rootWorkspaceId` equal to the project's workspace id and `worktreeRemoved` true
- **AND** the archived thread is listed among the project's archived threads
- **AND** the sidebar has no top-level folder row for the worktree
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/worktree-cleanup.spec.ts -g "an archived owner's removed worktree stays under its project without the tracking file"`

### Requirement: Old leftover entries move under their project at startup

At startup, pi-gui SHALL tie each saved workspace entry to its project when all of these hold: the entry has no project recorded yet, its path is `<worktree root>/<repo folder>/<folder>`, that folder does not exist, and exactly one saved workspace outside the worktree root has a path whose last part, turned into a slug as at worktree creation, equals `<repo folder>`. It SHALL leave every other entry unchanged. It SHALL delete no entry and no thread.

#### Scenario: Saved entries of worktrees removed before this change move under their project

- **WHEN** the user data folder holds a saved catalog with: a git project, two entries under `<user data>/worktrees/<project slug>/` whose folders do not exist, each with one archived thread, one entry under `<user data>/worktrees/no-such-repo/` whose folder does not exist, with one archived thread, and a second folder the user added outside the worktree root, whose name gives a different slug
- **AND** the app is launched with that user data
- **THEN** both entries under the project's slug have kind `worktree`, `rootWorkspaceId` equal to the project's workspace id and `worktreeRemoved` true, and their threads are listed among the project's archived threads
- **AND** the sidebar has no top-level folder row for either of them
- **AND** the entry under `no-such-repo` and the user-added folder are unchanged: kind `primary`, with their threads
- **AND** the saved catalog still has all five entries and all three archived threads
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/worktree-cleanup.spec.ts -g "saved entries of worktrees removed before this change move under their project"`
