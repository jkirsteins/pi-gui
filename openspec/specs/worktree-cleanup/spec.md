# worktree-cleanup Specification

## Purpose

TBD - created by archiving change track-and-clean-task-worktrees. Update Purpose after archive.

## Requirements

### Requirement: pi-gui records the worktrees it creates with a thread

When pi-gui creates a worktree together with a thread, it SHALL record the worktree's folder, branch, project, owner thread and creation time, and SHALL raise the created total by one. The owner SHALL be the thread created with the worktree. The records and the created and removed totals SHALL survive a restart, and Settings SHALL show both totals.

#### Scenario: A new worktree thread raises the created total and the totals survive a restart

- **WHEN** the user starts a new thread in the Worktree environment of a git project
- **THEN** Settings > General shows "Worktrees created" as 1 and "Worktrees removed" as 0
- **AND** `tracked-worktrees.json` in the user data folder has one record whose path is the worktree's folder, whose branch is the worktree's `pi/*` branch, whose project path is the project's folder, whose owner is the new thread, and whose creation time is a valid ISO time not before the test started
- **AND** after the app restarts with the same user data, Settings still shows 1 and 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/worktree-cleanup.spec.ts -g "a new worktree thread raises the created total and the totals survive a restart"`

#### Scenario: A thread forked into a worktree owns its worktree

- **WHEN** a Local thread with a scripted assistant reply is forked from that reply into the Worktree environment, and the user then archives the forked thread
- **THEN** Settings showed "Worktrees created" as 1 before the archive
- **AND** after the archive the fork's worktree folder and local branch no longer exist, and Settings shows "Worktrees removed" as 1
- **AND** the source thread is not archived
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/worktree-cleanup.spec.ts -g "a thread forked into a worktree owns its worktree"`

### Requirement: pi-gui creates worktrees only together with a thread

pi-gui SHALL NOT offer a way to create a worktree without a thread. The folder menu SHALL NOT show "Create permanent worktree", and the preload API SHALL NOT expose `createWorktree`. Every worktree pi-gui creates SHALL therefore have an owner thread.

#### Scenario: The folder menu offers no Create permanent worktree

- **WHEN** a git project is added and the user opens its folder menu in the workspace grouping
- **THEN** the menu has no "Create permanent worktree" item
- **AND** `window.piApp.createWorktree` is undefined in the renderer
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/worktree-cleanup.spec.ts -g "the folder menu offers no Create permanent worktree"`

### Requirement: Unrecorded worktrees are left alone

A worktree that pi-gui did not record SHALL never be removed by this capability and SHALL NOT change either total.

#### Scenario: A worktree made before tracking is neither removed nor counted

- **WHEN** a `pi/*` worktree is created with `git worktree add` outside pi-gui, the app opens it as a folder, the user starts a Local thread in it and archives that thread
- **THEN** the worktree folder and its local branch still exist
- **AND** Settings shows "Worktrees created" as 0 and "Worktrees removed" as 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/worktree-cleanup.spec.ts -g "a worktree made before tracking is neither removed nor counted"`

### Requirement: Archiving the owner removes its worktree

When a recorded worktree's owner thread is archived, pi-gui SHALL remove the worktree folder and delete its local branch, with no check for uncommitted, unpushed or unmerged work. It SHALL NOT delete the remote branch or any session file. A removal SHALL count in the removed total only when the folder and the local branch are both gone.

#### Scenario: Archiving the owner removes its folder and local branch even with unsaved work

- **WHEN** a thread is started in a new worktree, its branch is pushed to the project's remote, the worktree then gets one more unpushed commit, a modified tracked file, an untracked file and an ignored `target/` folder, and the user archives the thread from the sidebar
- **THEN** the worktree folder no longer exists and the local branch no longer exists in the project
- **AND** the remote still has the branch
- **AND** the thread's session file still exists
- **AND** Settings shows "Worktrees removed" as 1
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/worktree-cleanup.spec.ts -g "archiving the owner removes its folder and local branch even with unsaved work"`

#### Scenario: A removal that fails does not raise the removed total

- **WHEN** two threads are started in new worktrees, the first worktree gets a read-only subfolder that holds a file, and the user archives the first thread and then the second
- **THEN** the second worktree folder no longer exists
- **AND** Settings shows "Worktrees created" as 2 and "Worktrees removed" as 1
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/worktree-cleanup.spec.ts -g "a removal that fails does not raise the removed total"`

### Requirement: Archiving another thread keeps the worktree

Archiving a thread that is not a recorded worktree's owner, such as a worker in the owner's worktree, SHALL NOT remove that worktree.

#### Scenario: Archiving a worker alone keeps the worktree

- **WHEN** a thread is started in a new worktree, it starts a child thread with `create_child_thread`, and the user archives only the child
- **THEN** the worktree folder and its local branch still exist
- **AND** Settings shows "Worktrees removed" as 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/worktree-cleanup.spec.ts -g "archiving a worker alone keeps the worktree"`

### Requirement: Archiving a workflow thread archives its leads

Archiving an epic workflow thread SHALL archive its open subtask leads and their workers too, so each lead's worktree is removed.

#### Scenario: Archiving an epic workflow thread removes each lead's worktree

- **WHEN** an epic workflow has started two subtask leads in their own worktrees, one lead has started a worker with `create_child_thread` whose scripted run is still in progress, and the user archives the workflow thread from the sidebar
- **THEN** both leads are archived
- **AND** the worker is archived and its status is not running
- **AND** both leads' worktree folders and local branches no longer exist
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "archiving the workflow thread removes each lead's worktree"`

#### Scenario: A finished lead archived by the workflow loses its worktree

- **WHEN** an epic subtask's lead reaches stage done with a merged pull request and the workflow archives the idle lead
- **THEN** that lead's worktree folder and local branch no longer exist
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a finished lead archived by the workflow loses its worktree"`

### Requirement: A thread in a removed worktree is read-only

A thread whose workspace is a worktree that pi-gui removed after its owner was archived SHALL open with its transcript. It SHALL show the read-only composer surface with a notice instead of the composer, SHALL offer no Restore in its archived row or its thread menu, and SHALL NOT raise an error when opened. Its missing folder SHALL NOT raise a startup warning.

#### Scenario: A thread whose worktree was removed opens read-only without Restore, also after a restart

- **WHEN** a thread is started in a new worktree with a first message, the user archives it, its worktree folder is removed, and the user opens it from the Archived section, both before and after the app restarts
- **THEN** the transcript shows the first message
- **AND** `composer-read-only` is visible and the message box is not
- **AND** the archived row has no Restore button and the thread menu has no "Restore thread"
- **AND** the app state's `lastError` is empty
- **AND** after the restart the app state's `startupDiagnostics` has no entry for the worktree's path
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/worktree-cleanup.spec.ts -g "a thread whose worktree was removed opens read-only without Restore, also after a restart"`

### Requirement: Only the worktree tracker owns the tracked worktrees file

Only the worktree tracker module SHALL name `tracked-worktrees.json` or write it with the shared atomic writer. The state-owner guard SHALL accept both in that module and reject the file name in any other product module, like the other durable stores.

#### Scenario: The state-owner guard accepts the tracker and rejects the file name elsewhere

- **WHEN** the state-owner guard tests run on the real sources and on fixtures, and the worktree tracking unit test runs
- **THEN** every guard test passes, including the scan of all product modules, so the tracker may use the shared atomic writer
- **AND** a fixture that joins `tracked-worktrees.json` in `application/app-store.ts` is rejected with "uses tracked-worktrees.json outside its owner module", and the same text in the tracker module is accepted
- **AND** a tracker created with a user data folder whose saves fail still removes nothing when its owner is retired
- **Verified by:** `node --test scripts/state-owner-boundary.test.mjs && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/worktree-tracking.spec.ts -g "a retirement that cannot be saved removes nothing"`
