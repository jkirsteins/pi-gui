## ADDED Requirements

### Requirement: The thread and project action rules live in the core

`pi-client-core` SHALL hold the only copy of the rules of these actions: archive, restore, mark read, pin, fork, rename a thread or project, remove a project, remove a worktree, and Stop. The desktop window, the desktop main process and the phone core SHALL call these rules.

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
- **AND** mark read, fork, remove project, remove worktree and Stop give no early result
- **Verified by:** `cargo test --locked -p pi-client-core --test thread_actions`

### Requirement: Moving the action rules changes no behaviour

What the desktop and the phone do and show for these actions SHALL stay as it was before the move, with the differences between them. The phone SHALL get no action that it did not have before. Mark read, fork, remove project, remove worktree and Stop SHALL still show no result before the desktop answers.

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

### Requirement: Pending actions stay cheap on every state push

While an action is pending, each pushed state SHALL cost at most one core call for that action. The size of that call SHALL not grow with the number of threads in the state. Rows that the action does not touch SHALL stay the same objects.

#### Scenario: 100 pushed states with three pending actions

- **WHEN** the cost test takes a state of 1,000 threads of which 25 are pinned, starts an archive that takes 10 other threads along, a pin and a rename, and then applies all three to 100 pushed states
- **THEN** the core gets at most 300 calls, and each call sends at most 1,024 bytes
- **AND** the same test with 100 threads and no pinned thread sends calls of the same size
- **AND** the pinned thread goes first in the pinned order, before the 25 that were pinned
- **AND** in every result all rows except the archived, pinned and renamed ones are the same objects as in the pushed state
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-actions-cost.spec.ts`

### Requirement: The guard keeps the moved action rules in the core

The owner guard SHALL cover the files that the action rules came from. It SHALL fail when a moved function decides by itself again, when a surface stops calling a moved rule, when a question's text is written outside the core, or when the count of one of these files differs from `scripts/client-core-ratchet.json`.

#### Scenario: The guard fails when an action rule comes back

- **WHEN** the guard runs on each of these fixtures: `state-patches.ts` where `restoreSessionPatch` has a body that does not use the core; `thread-actions.tsx` with one more `if`; `use-session-composer.tsx` without its `canStop` call; `use-workspace-menu.tsx` with the text of the worktree question; `header.rs` that compares the names itself and does not call `name_changes`; `archive.rs` that decides with `finished` itself and does not call `archive_asks`, while `header.rs` still calls it; and then on the real repository
- **THEN** each of the six fixtures fails with an error that names the file and says new client logic belongs in the core
- **AND** the run on the real repository passes
- **Verified by:** `node --test --test-name-pattern="thread action rules" scripts/check-client-core-owner.test.mjs`
