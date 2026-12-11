# view-switching Specification

## Purpose

Makes a switch of the app's view (Settings, Skills, Extensions, Scheduled, New thread, Backlog and back to threads) show the new view at once, without waiting for Electron's main process, while main still learns and keeps the view of each window.

In these requirements, "held" means a core e2e test has stopped main's handler for the view request (`pi-gui:set-active-view`) from answering until the test releases it (see `slow-main-test-hook`). "Main's view" is the `activeView` in the state that main answers to the window's state request.

## Requirements

### Requirement: A view switch shows the new view at once

When the user opens Settings, Skills, Extensions, Scheduled, Backlog or the New thread screen, or goes back to threads, the window SHALL show the new view at once, before main answers the view request. The window SHALL still send the request to main. While the request waits, a state from main that still has the old view SHALL NOT change the view on screen, and the rest of that state SHALL still be shown.

#### Scenario: Views open at once and stay while main is held

- **WHEN** a git project with a backlog and two threads is open, one of its threads is open, the sidebar shows "Backlog", main's view handler is held, and the user clicks in this order: "Settings" in the sidebar, "Skills and extensions" on the Settings page, the "Extensions" tab, "Back to app", "Scheduled" in the sidebar, and, after a `sessionUpdated` event renames the other thread to "Renamed while switching", "Backlog" in the sidebar and "New thread" in the sidebar
- **THEN** right after each click, while the handler is still held, the window shows the Settings page, the Skills page, the Extensions page, the thread's composer, the Scheduled view, the Backlog view and the New thread screen respectively
- **AND** while the handler is held, main's view is still `threads`
- **AND** after the rename event, the sidebar shows "Renamed while switching" while the Scheduled view is still shown
- **AND** after release, main's view handler has been called exactly 7 times, main's view is `new-thread`, and the window still shows the New thread screen
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-view-switching.spec.ts -g "views open at once and stay while main is held"`

### Requirement: The newest view switch wins

A switch made while an earlier one waits for main SHALL show its view at once and SHALL send its request. A click on the view of the newest pending switch SHALL send nothing. Until main has answered every pending switch, the window SHALL show the newest view. After that, it SHALL show main's view, which is the newest view unless main changed the view itself later.

#### Scenario: Rapid view switches end on the newest view

- **WHEN** the window shows `threads` at revision 1, the user switches to `settings`, to `settings` again, to `skills` and to `scheduled` while main has answered none of them, then main pushes a state with revision 2 and view `threads`, then main answers the three requests in order with revisions 3, 4 and 5 and their own views
- **THEN** the shown view is `settings`, `settings`, `skills` and `scheduled` right after each switch
- **AND** main received exactly three view requests: `settings`, `skills` and `scheduled`
- **AND** the shown view is `scheduled` after the push and after each answer
- **AND** after the last answer no view change is pending, main's state as the window holds it has the view `scheduled`, and no view switch has failed
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/view-switch.spec.ts -g "rapid view switches end on the newest view"`

#### Scenario: A newer view from main wins once the switch settles

- **WHEN** the window shows `threads` at revision 1, the user switches to `scheduled`, then main pushes a state with revision 3 and view `new-thread`, and then main answers the switch with revision 2 and view `scheduled`
- **THEN** the shown view is `scheduled` after the push
- **AND** the shown view is `new-thread` after the answer
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/view-switch.spec.ts -g "a newer view from main wins once the switch settles"`

### Requirement: A failed view switch goes back and reports the error

When main rejects the newest view switch, or marks its answer with an error, the window SHALL show main's view for this window again. It SHALL show an alert at the top of the window, in every view, with main's message without Electron's "Error invoking remote method" prefix, and a Dismiss button. The alert SHALL stay until the user dismisses it or starts another view switch. When an older switch fails after a newer switch started, the window SHALL show nothing for that failure.

#### Scenario: Only the newest view switch reports its failure

- **WHEN** the window shows `threads`, the user switches to `settings` and then to `skills`, the `settings` request rejects, then the `skills` request rejects with "Error invoking remote method 'pi-gui:set-active-view': Error: no view", and then the user switches to `scheduled`
- **THEN** after the `settings` rejection the shown view is `skills` and no view switch has failed
- **AND** after the `skills` rejection the shown view is `threads` and the view switch has failed with the message "no view"
- **AND** after the switch to `scheduled` the view switch is pending and has no error
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/view-switch.spec.ts -g "only the newest view switch reports its failure"`

#### Scenario: A failed view switch goes back and shows the error

- **WHEN** a thread is open, main's view handler is held and set to fail with "forced view failure", the user clicks "Scheduled" in the sidebar, and the handler is released
- **THEN** the Scheduled view was shown while the handler was held
- **AND** after release the Scheduled view is gone, the thread's composer is shown, and main's view is `threads`
- **AND** an alert containing "forced view failure" is shown, and it does not contain "Error invoking remote method"
- **AND** clicking the alert's Dismiss button removes the alert
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-view-switching.spec.ts -g "a failed view switch goes back and shows the error"`

### Requirement: Each window keeps its own view across switches and restarts

A view switch in one window SHALL change neither the screen nor main's view of any other window. After a quit and a restart, the app SHALL show the view that main last stored, as it does today.

#### Scenario: A view switch in one window leaves the other window's view

- **WHEN** two windows show the same thread, main's view handler is held, and the user clicks "Settings" in the first window's sidebar, and then the handler is released
- **THEN** while held the first window shows the Settings page and the second window shows the thread's composer and no Settings page
- **AND** after release main's view is `settings` for the first window and `threads` for the second window, and the second window still shows the thread's composer
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/multi-window.spec.ts -g "a view switch in one window leaves the other window's view"`

#### Scenario: The last view survives a restart

- **WHEN** a thread is open, main's view handler is held, the user clicks "Scheduled" in the sidebar, the handler is released, main's view becomes `scheduled`, and the app quits and starts again with the same user data
- **THEN** after the restart the window shows the Scheduled view and main's view is `scheduled`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-view-switching.spec.ts -g "the last view survives a restart"`
