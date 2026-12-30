## MODIFIED Requirements

### Requirement: A thread in a removed worktree is read-only

A thread whose workspace is a worktree that pi-gui removed after its owner was archived SHALL open with its transcript. It SHALL show the read-only composer surface with a notice instead of the composer, SHALL offer no Restore in its archived row or its thread menu, and SHALL NOT raise an error when opened. Its missing folder SHALL NOT raise a startup warning. From the moment the owner is archived, pi-gui SHALL NOT open such a thread in pi, also while the folder still exists and before the app state marks the worktree removed, so a state refresh while the thread is selected does not fail.

#### Scenario: A thread whose worktree was removed opens read-only without Restore, also after a restart

- **WHEN** a thread is started in a new worktree with a first message, the user archives it, its worktree folder is removed, and the user opens it from the Archived section, both before and after the app restarts
- **THEN** the transcript shows the first message
- **AND** `composer-read-only` is visible and the message box is not
- **AND** the archived row has no Restore button and the thread menu has no "Restore thread"
- **AND** the app state's `lastError` is empty
- **AND** after the restart the app state's `startupDiagnostics` has no entry for the worktree's path
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/worktree-cleanup.spec.ts -g "a thread whose worktree was removed opens read-only without Restore, also after a restart"`

#### Scenario: The next lead starts while the user views the archived lead before it

- **WHEN** an epic workflow has TASK-1.3 waiting on TASK-1.2, TASK-1.2's lead is idle and selected in the window, its task state reaches done, a state refresh is held before it publishes, the runner runs, and the refresh is released only after the lead's worktree folder is gone and no pi process holds the lead's session
- **THEN** TASK-1.3 is saved running with no error, and its lead is a new thread titled "TASK-1.3 Third" whose sidebar row has `data-parent-thread` equal to the workflow thread's key
- **AND** TASK-1.2 is saved merged with its lead marked archived
- **AND** TASK-1.2's lead is archived and still selected, and the app state's `lastError` is empty
- **Verified by:** `node apps/desktop/scripts/run-core-spec.mjs core/epic-workflow.spec.ts -g "the next lead starts while the user views the archived lead before it"`

## ADDED Requirements

### Requirement: A failed background start leaves no open thread

A thread that pi-gui starts without selecting it (an epic workflow lead, a thread an agent starts) SHALL either be returned to its caller or be closed. When publishing the new thread to the app state fails, pi-gui SHALL archive that thread and retire the worktree it owns, so the worktree is removed, and SHALL pass the failure to the caller. A failure of that archive SHALL be logged and SHALL NOT replace the first failure.

#### Scenario: A background start whose publish fails closes the thread it made

- **WHEN** a background start in the Worktree environment runs over a fake store whose state refresh fails with "list failed"; one more runs over a fake store whose refresh fails the same way and whose archive fails with "archive failed"; and one more runs over a fake store whose refresh succeeds
- **THEN** the first start rejects with "list failed" after it created one worktree and one session, the session was archived, its owned worktree was retired, and no worktree was destroyed directly
- **AND** the second start rejects with "list failed" and retired nothing
- **AND** the third start returns the session and the worktree's path, and nothing was archived or retired
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-start.spec.ts -g "a background start whose publish fails closes the thread it made"`
