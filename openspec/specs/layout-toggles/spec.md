# layout-toggles Specification

## Purpose

TBD - created by archiving change instant-sidebar-toggles. Update Purpose after archive.

## Requirements

### Requirement: A layout toggle changes the screen at once on every press

A layout toggle is the primary sidebar (its button, its shortcut, the narrow-window drawer, and opening it for a rename), the fold of one folder group in the sidebar, or the side panel. Each press SHALL show its value at once, before main answers, and SHALL send that value to main, also while an earlier press of the same toggle still waits. Until main has answered every pending press of a toggle, the window SHALL show the newest press. Main SHALL end on the newest value.

#### Scenario: Sidebar and folder toggles apply at once on every press while main is held

- **WHEN** a project with one open thread is shown in Workspace grouping, main's sidebar-collapse and folder-collapse handlers are held, and the user, in this order, presses the sidebar shortcut (Cmd+B on macOS, Ctrl+B elsewhere), presses the rename shortcut (Shift+Cmd+R on macOS, Ctrl+Shift+R elsewhere), presses Escape, clicks the project's folder row three times, and presses the sidebar shortcut again
- **THEN** right after each step, while the handlers are held, the window shows in turn: the sidebar hidden; the sidebar shown with the rename field of the open thread; the folder folded, unfolded and folded again; the sidebar hidden
- **AND** while the handlers are held, main's state still has the sidebar shown and no folded folder
- **AND** after release, main's sidebar-collapse handler has been called exactly 3 times and its folder-collapse handler exactly 3 times, main's state has the sidebar collapsed and the folder folded, and the window shows the sidebar hidden
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-layout-toggles.spec.ts -g "sidebar and folder toggles apply at once on every press while main is held"`

#### Scenario: The sidebar button and the narrow-window drawer apply at once while main is held

- **WHEN** a project with one open thread is shown, main's sidebar-collapse handler is held, and the user clicks the sidebar toggle button twice; then the window is resized to 560 px wide, which shows the shown sidebar as a drawer, and the user presses Escape, clicks the sidebar toggle button, and clicks the drawer backdrop
- **THEN** right after each step, while the handler is held, the window shows in turn: the sidebar hidden; the sidebar shown; the drawer and its backdrop shown; the sidebar and backdrop hidden; the drawer and its backdrop shown; the sidebar and backdrop hidden
- **AND** while the handler is held, main's state still has the sidebar shown
- **AND** after release, main's sidebar-collapse handler has been called exactly 5 times, main's state has the sidebar collapsed, and the window shows the sidebar hidden
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-layout-toggles.spec.ts -g "the sidebar button and the narrow-window drawer apply at once while main is held"`

#### Scenario: The side panel toggles at once while main is held

- **WHEN** a thread is open, main's handlers that read and save the side panel layout are held, the window is reloaded so that it reads the thread's layout again, and the user clicks the side panel toggle in the top bar, clicks the toggle in the side panel, and presses the side panel shortcut (Cmd+Option+B on macOS, Ctrl+Alt+B elsewhere); then the read handler is released while the save handler stays held, and the user clicks the toggle in the side panel
- **THEN** right after each press, the side panel is shown, hidden, shown and hidden
- **AND** after the save handler is released, the layout that main has saved for the thread has the side panel hidden
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-layout-toggles.spec.ts -g "the side panel toggles at once while main is held"`

#### Scenario: Answers to older presses do not undo the newest press

- **WHEN** the window shows the sidebar at revision 1, the user presses the sidebar toggle three times (hide, show, hide) and folds and then unfolds folder `w1`, all before main answers, and then main answers the sidebar requests in order with revisions 2, 3 and 4 and the values of their own presses, and the first folder request with revision 5 and `w1` folded
- **THEN** right after each press the shown value is the value of that press
- **AND** main received the sidebar values hide, show, hide and the folder values fold, unfold
- **AND** after each answer the shown sidebar is hidden and folder `w1` is shown unfolded
- **AND** after the last sidebar answer no sidebar change is pending and no sidebar overlay is left
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/layout-toggles.spec.ts -g "answers to older presses do not undo the newest press"`

### Requirement: A state from main does not undo a pending toggle

While a press of a layout toggle waits for main, a state from main that still has the old value SHALL NOT change the toggle on screen. The rest of that state SHALL still be shown.

#### Scenario: A state from main does not undo a pending toggle

- **WHEN** projects A and B are shown in Workspace grouping, A has one thread, B has the open thread and one other thread, main's sidebar-collapse and folder-collapse handlers are held, the user folds A's folder, a `sessionUpdated` event renames B's other thread to "Renamed while folded", the user presses the sidebar shortcut, and a `sessionUpdated` event renames the open thread to "Renamed while hidden"
- **THEN** after the first event the sidebar shows "Renamed while folded" and A's folder is still folded
- **AND** after the second event the thread header shows "Renamed while hidden" and the sidebar is still hidden
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-layout-toggles.spec.ts -g "a state from main does not undo a pending toggle"`

### Requirement: A failed toggle goes back and shows the error where it is visible

When main rejects the newest press of the sidebar or a folder toggle, or marks its answer with an error, the window SHALL show main's value again and an alert with main's message, without Electron's "Error invoking remote method" prefix, and with a Dismiss button. A folder alert SHALL show directly under the folder row. A sidebar alert SHALL show at the top of the window in every view, because the sidebar may be hidden after the rollback.

#### Scenario: Failed toggles go back and show their errors

- **WHEN** a project with one open thread is shown in Workspace grouping, main's folder-collapse handler is held and set to fail with "forced folder failure", the user folds the project's folder, and the handler is released; then main's sidebar-collapse handler is held and set to fail with "forced sidebar failure", the user presses the sidebar shortcut, and the handler is released
- **THEN** the folder was folded while held, and after release it is unfolded and an alert containing "forced folder failure" is shown directly under the folder row
- **AND** the sidebar was hidden while held, and after release it is shown again and an alert containing "forced sidebar failure" is shown inside the element with test id `window-action-errors`
- **AND** neither alert contains "Error invoking remote method"
- **AND** clicking the Dismiss button of the sidebar alert removes the element with test id `window-action-errors`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-layout-toggles.spec.ts -g "failed toggles go back and show their errors"`

### Requirement: Toggle values survive a restart

After a quit and a restart, the app SHALL show the sidebar, the folder folds and the side panel of each thread with the values that main last stored, as it does today.

#### Scenario: The newest toggle values survive a restart

- **WHEN** a project with one open thread is shown in Workspace grouping, main's sidebar-collapse, folder-collapse and side panel save handlers are held, the user folds the project's folder, shows the side panel and hides the sidebar, the handlers are released, main has answered every request, and the app quits and starts again with the same user data
- **THEN** after the restart the same thread is open, the sidebar is hidden and the side panel is shown
- **AND** after the user presses the sidebar shortcut, the project's folder is shown folded
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-layout-toggles.spec.ts -g "the newest toggle values survive a restart"`
