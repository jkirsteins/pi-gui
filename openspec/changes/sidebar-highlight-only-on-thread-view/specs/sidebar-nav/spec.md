## ADDED Requirements

### Requirement: A thread row is highlighted only while a thread is on screen

The sidebar SHALL highlight a thread row (class `session-row--active`) only while the thread view is on screen. On the New thread, Scheduled and Backlog views no thread row SHALL be highlighted, also when a thread is still selected. Opening a thread from the sidebar SHALL highlight its row again.

#### Scenario: A non-thread view replaces an open thread

- **WHEN** a project has a backlog, and the user opens one of its threads and then opens New thread; then opens the thread again and opens Scheduled; then opens the thread again and opens Backlog
- **THEN** on the new thread view (test id `new-thread-logo`), the Scheduled view (test id `scheduled-tasks-view`) and the Backlog view (test id `backlog-view`) no row in the sidebar has the class `session-row--active`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-nav.spec.ts -g "a non-thread view replaces an open thread"`

#### Scenario: Back on a thread from the Scheduled view

- **WHEN** the sidebar groups threads by folder, one thread is pinned and another is not, and the user opens Scheduled and clicks the unpinned thread's row in its folder group, then opens Scheduled again and clicks the pinned thread's row under Pinned threads
- **THEN** after each click the clicked row has the class `session-row--active`, and it is the only row that has it
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-nav.spec.ts -g "the open thread row is highlighted again, in a folder group and when pinned"`
