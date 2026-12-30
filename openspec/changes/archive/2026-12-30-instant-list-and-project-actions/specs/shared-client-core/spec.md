## MODIFIED Requirements

### Requirement: The thread and project action rules live in the core

`pi-client-core` SHALL hold the only copy of the rules of these actions: archive, restore, mark read, pin, fork, rename a thread or project, remove a project, remove a worktree, archive and restore a script run, pause, resume and delete a scheduled task, and Stop. It SHALL say what each shows before the desktop answers. The desktop window, the desktop main process and the phone core SHALL call these rules.

#### Scenario: The core gives the results that the TypeScript rules gave

- **WHEN** the parity test takes its 200 fixed random states and makes, for each, a digest of every thread's menu, archive family and next selection, and of the archive, restore, pin, unpin and rename results on the clicked state, on a later state and on a state without the thread
- **THEN** each digest equals the one stored from the TypeScript rules before they moved
- **AND** the rows that an action does not touch are the same objects as before the action
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-actions-parity.spec.ts`

#### Scenario: The small rules and texts are fixed

- **WHEN** the core's action tests run
- **THEN** Stop is possible only on a running thread that no other thread leads, and Fork only on a thread that is not running
- **AND** an empty name or the same name is no change
- **AND** the four questions have the texts `Archive "<title>"? It is not done.`, `Remove worktree <name>? This removes the git worktree from disk.`, `Remove <name> from the sidebar? This will not delete any files.` and `Remove <name> from the desktop app? This will not delete any files.`
- **AND** fork and Stop give no early result
- **AND** mark read clears the unread mark; an archived run is archived and a restored one is not; a paused task is paused and a resumed one active, both without a next run; and a deleted task is gone
- **AND** removing a project takes it and its removed worktrees out of the list, keeps its other worktrees, and selects the first folder that is left with its first thread
- **AND** removing a worktree whose project is not listed takes it out, and moves the selection the same way only when the worktree was selected; when its project is listed there is no early result
- **AND** a removal does not move the selection when the user has moved it since the click
- **Verified by:** `cargo test --locked -p pi-client-core --test thread_actions`

### Requirement: Moving the action rules changes no behaviour

What the desktop and the phone do for these actions SHALL stay as it was before the move, with the differences between them. The phone SHALL get no action that it did not have before. Fork and Stop SHALL get no early result from the core.

#### Scenario: The existing action tests pass

- **WHEN** the existing unit tests of the thread menu, the early results, the archive family, the action calls and the phone's commands run
- **THEN** they pass
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-actions.spec.ts apps/desktop/tests/unit/state-patches.spec.ts apps/desktop/tests/unit/archive-family.spec.ts apps/desktop/tests/unit/thread-list-parity.spec.ts apps/desktop/tests/unit/remaining-action-calls.spec.ts apps/desktop/tests/unit/composer-action-calls.spec.ts apps/desktop/tests/unit/workflow-archive.spec.ts apps/desktop/tests/unit/phone-commands.spec.ts apps/desktop/tests/unit/phone-projects.spec.ts`

#### Scenario: Both surfaces run the same action cases

- **WHEN** the shared suite runs on the phone core and on the window core
- **THEN** both run and pass `suite_an_archived_thread_leaves_the_list_and_returns_when_the_host_refuses`, `suite_a_thread_that_is_not_done_asks_before_it_archives`, `suite_an_empty_or_unchanged_project_name_sends_nothing` and `suite_stop_needs_a_running_thread_that_no_other_thread_leads`
- **Verified by:** `node scripts/check-client-core-suite.mjs`

#### Scenario: The phone's actions behave as before

- **WHEN** the existing phone core tests for archiving, project headers, Stop and task threads run
- **THEN** they pass
- **Verified by:** `cargo test --locked -p pi-remote-core --test archive --test project_header --test mirror --test task_threads`

#### Scenario: The real window runs the actions as before

- **WHEN** existing Core lane tests run in the built app: the thread menu's rename, archive, restore and mark read; the archive question; early archive, pin and restore; a failed project rename; project progress; Stop on a sub-thread and on a top-level thread; and a fork
- **THEN** they pass
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-menu.spec.ts apps/desktop/tests/core/sidebar-archive-confirm.spec.ts apps/desktop/tests/core/responsive-actions.spec.ts apps/desktop/tests/core/thread-stop.spec.ts apps/desktop/tests/core/fork-from-message.spec.ts -g "right-click thread menu supports|asks before archiving|with no dialog|leaves the sidebar at once|moves to Pinned at once|restored thread is listed at once|a renamed project shows|project actions show progress|running sub-thread shows no Stop|stop on a top-level thread|forks a thread from"`
