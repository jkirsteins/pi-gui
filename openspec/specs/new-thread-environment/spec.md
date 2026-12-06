# new-thread-environment Specification

## Purpose

Decides which environment, the folder itself (Local) or a new git worktree made from it (Worktree), the New thread surface selects by default and which environments it offers for the chosen folder.

## Requirements

### Requirement: Desktop state reports whether a folder is a git repository

Each folder in the desktop state sent to the renderer SHALL say whether it is a git repository. A folder is a git repository when the app's worktree catalog has a row for the folder itself. A worktree folder is always a git repository.

#### Scenario: A git folder is reported as a git repository

- **WHEN** workspace records are built for a folder that has its own primary row in the worktree catalog
- **THEN** that folder's record says it is a git repository
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-records.spec.ts -g "a folder with its own primary worktree row is a git repository"`

#### Scenario: A plain folder is not reported as a git repository

- **WHEN** workspace records are built for a folder that has no row in the worktree catalog
- **THEN** that folder's record says it is not a git repository
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-records.spec.ts -g "a folder without worktree rows is not a git repository"`

#### Scenario: A worktree folder is reported as a git repository

- **WHEN** workspace records are built for a folder that the catalog lists as a linked worktree of another folder
- **THEN** that folder's record says it is a git repository
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-records.spec.ts -g "a linked worktree folder is a git repository"`

### Requirement: New threads in a git folder default to Worktree

When the New thread surface opens for a folder that is a git repository, it SHALL select Worktree. Starting the thread without changing the selection SHALL run it in a new git worktree made from that folder, not in the folder itself.

#### Scenario: Starting a thread in a git folder without touching the toggle uses a worktree

- **WHEN** the user opens New thread for a git folder, types a prompt, and starts the thread without clicking Local or Worktree
- **THEN** Worktree is shown as selected before the start
- **AND** the started thread belongs to a new worktree folder of that git folder, not to the git folder itself
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-environment.spec.ts -g "a git folder starts new threads in a worktree by default"`

### Requirement: Local stays available for git folders

For a git folder, the user SHALL be able to select Local on the New thread surface, and the thread SHALL then start in the folder itself. The choice SHALL apply only to that start: the next time the New thread surface opens, Worktree SHALL be selected again.

#### Scenario: Choosing Local starts the thread in the folder itself

- **WHEN** the user opens New thread for a git folder, clicks Local, and starts the thread
- **THEN** the started thread belongs to the git folder itself and no new worktree folder is created
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-environment.spec.ts -g "choosing Local in a git folder starts the thread in the folder itself"`

#### Scenario: The next New thread surface is back on Worktree

- **WHEN** the user starts a thread in a git folder with Local selected and then opens New thread again for the same folder
- **THEN** Worktree is shown as selected
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-environment.spec.ts -g "the new thread surface returns to Worktree after a Local start"`

### Requirement: Folders that are not git repositories use Local only

When the folder chosen on the New thread surface is not a git repository, the surface SHALL select Local and SHALL disable the Worktree button, so a thread there always starts in the folder itself.

#### Scenario: A plain folder defaults to Local with Worktree disabled

- **WHEN** the user opens New thread for a folder that is not a git repository
- **THEN** Local is shown as selected and the Worktree button is disabled
- **AND** starting the thread succeeds and the thread belongs to that folder
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-environment.spec.ts -g "a non-git folder defaults to Local and cannot pick Worktree"`

#### Scenario: Changing the folder picker updates the selection

- **WHEN** the New thread surface is open for a git folder and the user changes the folder picker to a non-git folder, then back to the git folder
- **THEN** after the first change Local is selected and Worktree is disabled
- **AND** after the second change Worktree is selected and enabled
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-environment.spec.ts -g "switching the folder picker between git and non-git folders updates the environment"`
