# startup-thread-selection Specification

## Purpose

TBD - created by archiving change skip-archived-thread-on-startup. Update Purpose after archive.

## Requirements

### Requirement: Startup never reopens an archived thread

When the app starts and the thread saved as selected is archived, the app SHALL show the New thread screen with no thread selected. The selected project SHALL be the project the archived thread belongs to; for a thread in a task worktree, that is the worktree's root project. When the saved thread is not archived, the app SHALL reopen it as before.

#### Scenario: Archived saved thread opens the New thread screen after relaunch

- **WHEN** a thread in a project is selected, the app is closed, the thread is marked archived in `catalogs.json`, and the app is launched again with the same user data
- **THEN** the app state has `activeView` "new-thread", an empty `selectedSessionId` and the project as `selectedWorkspaceId`, the New thread screen (`new-thread-logo`) is visible, the transcript of the archived thread is not shown, and the thread is listed in the sidebar's Archived section
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:reopen-state --grep "reopens to the New thread screen when the saved thread is archived"`

#### Scenario: Archived worktree thread resolves to its root project

- **WHEN** the startup selection is computed for a saved thread that is archived and lives in a linked worktree workspace whose root project is another workspace
- **THEN** the result selects the root project, no thread, and the "new-thread" view
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/startup-selection.spec.ts --grep "archived worktree thread resolves to the root project's New thread screen"`

#### Scenario: Open saved thread is kept

- **WHEN** the startup selection is computed for a saved thread that exists and is not archived, in a project that also has archived threads
- **THEN** the result keeps the saved project and thread and does not switch to the "new-thread" view
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/startup-selection.spec.ts --grep "open saved thread is kept"`

### Requirement: Fallback selection skips archived threads

When the preferred thread is not among a workspace's threads and the app falls back to another thread in that workspace, it SHALL choose only a thread that is not archived. If every thread in the workspace is archived, it SHALL select no thread. A preferred thread that exists SHALL still be returned even if it is archived, so an archived thread opened on purpose stays open while the app runs.

#### Scenario: Fallback picks an open thread over an earlier archived one

- **WHEN** the selected thread is resolved for a workspace whose first catalog thread is archived and whose second is open, with a preferred thread id that does not exist
- **THEN** the second (open) thread is returned
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/startup-selection.spec.ts --grep "fallback skips archived threads"`

#### Scenario: Fallback selects nothing when every thread is archived

- **WHEN** the selected thread is resolved for a workspace whose threads are all archived, with a preferred thread id that does not exist
- **THEN** an empty thread id is returned
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/startup-selection.spec.ts --grep "fallback selects nothing when every thread is archived"`

#### Scenario: Archived thread chosen on purpose is kept

- **WHEN** the selected thread is resolved with a preferred thread id that exists in the workspace and is archived
- **THEN** that archived thread id is returned
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/startup-selection.spec.ts --grep "archived thread chosen on purpose is kept"`
