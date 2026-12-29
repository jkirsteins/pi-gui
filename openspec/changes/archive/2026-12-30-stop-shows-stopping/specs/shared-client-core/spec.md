## ADDED Requirements

### Requirement: The core holds a stop until its run ends

`pi-client-core` SHALL hold the only copy of this rule, for the phone core and the window core. A stop is held from the press on a thread that can be stopped. While it is held and the thread runs, the thread is stopping and another Stop for it SHALL send nothing. The hold SHALL end when the thread is seen not running, when the stop fails, or 2 seconds after an `ok` answer.

#### Scenario: A stop shows until its run ends, and a failed one gives Stop back

- **WHEN** the shared suite runs on the phone core and on the window core, with a running thread, stops held by the host, and the user presses Stop twice
- **THEN** right after the first press the thread is stopping, and the host got one stop
- **WHEN** the user types and sends a message
- **THEN** the message goes out, and the thread is still stopping
- **WHEN** the host refuses the stop
- **THEN** the thread is not stopping and Stop is offered again
- **WHEN** the user presses Stop again, and the host answers `ok` while the thread still runs
- **THEN** the thread is still stopping
- **WHEN** the thread becomes idle and then runs again
- **THEN** the thread is not stopping and Stop is offered
- **WHEN** the user presses Stop, the thread becomes idle and runs again before the answer, and then the answer arrives
- **THEN** the thread is not stopping before or after the answer
- **WHEN** the user presses Stop, the host answers `ok`, and the thread runs for 2 more seconds
- **THEN** the thread is not stopping and Stop is offered
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core client_core suite_a_stop_shows_until_its_run_ends && node scripts/check-cargo-test.mjs pi-client-wasm client_core suite_a_stop_shows_until_its_run_ends && node scripts/check-client-core-suite.mjs`

## MODIFIED Requirements

### Requirement: Moving the action rules changes no behaviour

What the desktop and the phone do and show for these actions SHALL stay as it was before the move, with the differences between them. The phone SHALL get no action that it did not have before. Mark read, fork, remove project and remove worktree SHALL still show no result before the desktop answers. Stop SHALL show only that the thread is stopping.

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
