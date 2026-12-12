# sidebar-nav Specification

## Purpose

Defines which entries the desktop sidebar's top navigation shows, and how the views that are not listed there stay reachable.

## Requirements

### Requirement: Sidebar navigation shows only New thread, Scheduled and Settings

The sidebar's top navigation SHALL show exactly three entries, in this order: "New thread", "Scheduled" and "Settings". The sidebar SHALL NOT show a "Threads", "Skills" or "Extensions" navigation button.

#### Scenario: Sidebar shows only the three entries

- **WHEN** the app is open with one workspace that has one thread, and the sidebar is expanded
- **THEN** the sidebar contains buttons named exactly "New thread", "Scheduled" and "Settings", in that top-to-bottom order, and contains no button whose accessible name is exactly "Threads", "Skills" or "Extensions"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-nav --grep "sidebar shows only new thread, scheduled and settings"`

### Requirement: Skills and Extensions stay reachable without the sidebar

The Skills and Extensions views SHALL remain reachable from Settings and from the command palette.

#### Scenario: Skills and Extensions open from Settings

- **WHEN** the user clicks "Settings" in the sidebar, then "Skills and extensions" in the settings navigation, then the "Extensions" tab
- **THEN** after the second click the Skills surface (test id `skills-surface`) is visible, and after the third click the Extensions surface (test id `extensions-surface`) is visible
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-nav --grep "skills and extensions open from settings"`

#### Scenario: Skills and Extensions open from the command palette

- **WHEN** the user opens the command palette and runs "Skills", then goes back to the app, opens the command palette again and runs "Extensions"
- **THEN** the Skills surface (test id `skills-surface`) is visible after the first command and the Extensions surface (test id `extensions-surface`) is visible after the second
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-nav --grep "skills and extensions open from the command palette"`

### Requirement: Selecting a thread or starting a new one leaves the Scheduled view

With no "Threads" navigation button, selecting a thread in the sidebar list SHALL switch from the Scheduled view to that thread's conversation view, and clicking "New thread" SHALL switch from the Scheduled view to the new thread view.

#### Scenario: Clicking a thread from the Scheduled view opens it

- **WHEN** the user clicks "Scheduled" in the sidebar and then clicks an existing thread's row in the sidebar thread list
- **THEN** the Scheduled view (test id `scheduled-tasks-view`) is no longer visible, the composer is visible, and the app's active view is the thread view with that thread selected
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-nav --grep "clicking a thread from the scheduled view opens it"`

#### Scenario: Clicking New thread from the Scheduled view opens the new thread view

- **WHEN** the user clicks "Scheduled" in the sidebar and then clicks "New thread" in the sidebar
- **THEN** the Scheduled view (test id `scheduled-tasks-view`) is no longer visible, the new thread view (test id `new-thread-logo`) is visible, and the app's active view is the new thread view
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-nav --grep "clicking new thread from the scheduled view opens the new thread view"`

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
