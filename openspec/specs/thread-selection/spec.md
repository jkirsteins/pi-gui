# thread-selection Specification

## Purpose

Makes a click on a thread or a project show it at once, without waiting for Electron's main process, while main still owns the selection.

In these requirements, "held" means a core e2e test has stopped main's handler for a request from answering until the test releases it, and "delayed" means the test makes each call of a handler wait a fixed time before it runs (see `slow-main-test-hook`). "Main's thread" is the `selectedWorkspaceId` and `selectedSessionId` in the state that main answers to the window's state request. "The select-thread handler" is main's handler for `pi-gui:select-session`, and "the select-project handler" is main's handler for `pi-gui:select-workspace`.

## Requirements

### Requirement: A thread click shows the thread at once

When the user opens a thread from the sidebar, the command palette, the workflow board or a thread shortcut, the window SHALL at once mark that thread's sidebar row as active and show its title in the header, before main answers. Until main's state and history for that thread arrive, the transcript SHALL show a status named "Loading history..." and SHALL NOT show the messages of the thread that was open before. The window SHALL still send the selection to main.

#### Scenario: A slowed thread click switches at once and loads its history

- **WHEN** a project has the threads "Alpha" and "Bravo", Alpha's transcript has the reply "alpha reply" and Bravo's transcript has the reply "bravo reply", Alpha is open, the select-thread handler is held, and the user clicks Bravo in the sidebar
- **THEN** while the handler is held, Bravo's sidebar row is the only active row, the header title is "Bravo", the transcript shows the status "Loading history..." and does not contain "alpha reply", and main's thread is still Alpha
- **AND** the select-thread handler was called once, with Bravo
- **AND** after release, the transcript contains "bravo reply" and no "Loading history..." status, and main's thread is Bravo
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts -g "a slowed thread click switches at once and loads its history"`

### Requirement: The last thread clicked wins

A thread click while an earlier selection waits for main SHALL show its thread at once and SHALL send its request. A click on the thread of the newest pending selection SHALL send nothing. While a newer selection waits, a state from main for an older selection SHALL NOT show the older thread in the header or as the active sidebar row.

#### Scenario: Rapid thread clicks end on the last one without flipping back

- **WHEN** a project has the threads "One", "Two", "Three" and "Four", One is open, the select-thread handler is held, the user clicks Two, Three, Four and Four again in the sidebar, the test starts recording the header title and the active sidebar row's title at every change of the page, and then the handler is released
- **THEN** right after each click, the header title is the title of the thread just clicked
- **AND** the select-thread handler was called exactly 3 times, with Two, Three and Four in that order
- **AND** after release, main's thread is Four, the header title is "Four" and Four's row is the active row
- **AND** every header title and active row title recorded from the release until main's thread is Four and the composer is no longer busy is "Four"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts -g "rapid thread clicks end on the last one without flipping back"`

### Requirement: Drafts stay with their own thread

When the user opens another thread or project, the draft typed in the open thread SHALL be saved to that thread. Until main has the newly opened thread selected and has answered every earlier click on another thread or project, the composer SHALL be empty, SHALL be marked busy (`aria-busy="true"` on the composer area), and SHALL take no typed input. After that, the composer SHALL show the opened thread's own saved draft and SHALL take input again.

#### Scenario: Drafts stay with their own thread across a slowed switch

- **WHEN** a project has the threads "Draft Alpha" and "Draft Bravo", main has saved the draft "bravo draft" for Draft Bravo, Draft Alpha is open, the user types "alpha draft" into the composer, the select-thread handler is held, and the user clicks Draft Bravo in the sidebar at once
- **THEN** while the handler is held, the header title is "Draft Bravo", the composer is empty, and the composer area has `aria-busy="true"`
- **AND** after the test tries to focus the composer and types "stray", the composer is still empty
- **AND** after release, the composer shows "bravo draft" and the composer area is no longer busy
- **AND** after the user opens Draft Alpha, the composer shows "alpha draft" and main's draft is "alpha draft"
- **AND** after the user opens Draft Bravo again, the composer shows "bravo draft" and main's draft is "bravo draft"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts -g "drafts stay with their own thread across a slowed switch"`

#### Scenario: A draft typed just before a project click stays with its thread

- **WHEN** the projects "alpha" and "beta" are open, alpha has the thread "Draft Alpha" with the saved draft "old saved draft", beta has no threads, Draft Alpha is open, the select-project handler is held, and the user types "unsaved alpha edit" into the composer and at once clicks beta's folder row, before the draft save fires
- **THEN** while the handler is held, beta's folder row is active
- **AND** after release and after the user opens Draft Alpha again, the composer shows "unsaved alpha edit" and main's draft is "unsaved alpha edit"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts -g "a draft typed just before a project click stays with its thread"`

#### Scenario: A click back to the open thread keeps the composer busy until main settles

- **WHEN** a project has the threads "Draft Alpha" and "Draft Bravo", main has saved the draft "saved alpha draft" for Draft Alpha, Draft Alpha is open, the select-thread handler is held, and the user clicks Draft Bravo and then Draft Alpha in the sidebar
- **THEN** while the handler is held, the header title is "Draft Alpha", the composer is empty, and the composer area has `aria-busy="true"`
- **AND** after the test tries to focus the composer and types "stray", the composer is still empty
- **AND** the select-thread handler was called exactly 2 times, with Draft Bravo and then Draft Alpha
- **AND** after release, the composer shows "saved alpha draft", the composer area is no longer busy, and main's draft is "saved alpha draft"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts -g "a click back to the open thread keeps the composer busy until main settles"`

#### Scenario: A failed click back to the open thread restores its draft

- **WHEN** a project has the threads "Draft Alpha" and "Draft Bravo", main has saved the draft "saved alpha draft" for Draft Alpha, Draft Alpha is open, the select-thread handler is held and set to fail with "forced thread failure", the user clicks Draft Bravo and then Draft Alpha in the sidebar, and the handler is released
- **THEN** while the handler was held, the composer was empty and the composer area had `aria-busy="true"`
- **AND** after release, an alert containing "forced thread failure" is shown, the header title is "Draft Alpha", and main's thread is Draft Alpha
- **AND** the composer shows "saved alpha draft", the composer area is no longer busy, and main's draft is "saved alpha draft"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts -g "a failed click back to the open thread restores its draft"`

### Requirement: A project click selects the project at once

When the user selects a project from its sidebar folder row or from the command palette, the window SHALL at once mark that project's folder row as active and show the project in the top bar, before main answers. The window SHALL still send the selection to main.

#### Scenario: A slowed project click selects the project at once

- **WHEN** the projects "alpha" and "beta" are open, alpha has an open thread, beta has no threads, the select-project handler is held, and the user clicks beta's folder row in the sidebar
- **THEN** while the handler is held, beta's folder row is active, alpha's folder row is not active, the top bar shows beta's name, and main's selected project is still alpha
- **AND** the select-project handler was called once, with beta's id
- **AND** after release, main's selected project is beta and beta's folder row is still active
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts -g "a slowed project click selects the project at once"`

### Requirement: A failed selection goes back and reports the error

When main rejects the newest thread or project selection, or marks its answer with an error, the window SHALL show main's thread and project again. It SHALL show the error in the alert at the top of the window that view switches use, with main's message without Electron's "Error invoking remote method" prefix, and a Dismiss button.

#### Scenario: A failed thread or project click goes back and shows the error

- **WHEN** the projects "alpha" and "beta" are open, alpha has the threads "Alpha" and "Bravo", beta has no threads, Alpha is open, the select-thread handler is held and set to fail with "forced thread failure", the user clicks Bravo in the sidebar, and the handler is released
- **THEN** while the handler was held, the header title was "Bravo"
- **AND** after release, the header title is "Alpha", Alpha's row is the active row, main's thread is Alpha, and an alert containing "forced thread failure" and not "Error invoking remote method" is shown
- **AND** clicking the alert's Dismiss button removes the alert
- **AND** when the select-project handler is then held and set to fail with "forced project failure", the user clicks beta's folder row, and the handler is released, beta's folder row was active while held, and after release alpha's folder row is active again, beta's is not, the header title is "Alpha", main's selected project is alpha, and an alert containing "forced project failure" is shown
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts -g "a failed thread or project click goes back and shows the error"`

### Requirement: A thread click replaces a pending view switch

When the user opens a thread while a view switch waits for main, the window SHALL show the thread at once, not the pending view. A later switch to the same view as the replaced switch SHALL show that view at once and SHALL send its request to main.

#### Scenario: A thread click replaces a pending view switch

- **WHEN** a project has the threads "Alpha" and "Bravo", Alpha is open, main's view handler and the select-thread handler are both delayed by 8000 ms, and the user clicks "Scheduled" in the sidebar, then Bravo, then "Scheduled" again
- **THEN** after the first click the Scheduled view is shown
- **AND** after the Bravo click the Scheduled view is gone, the header title is "Bravo", the composer is shown and Bravo's row is the active row
- **AND** after the second "Scheduled" click the Scheduled view is shown, while main's view is still `threads` and main's thread is still Alpha
- **AND** after main has answered every request, main's view handler was called exactly 2 times, both with `scheduled`, the select-thread handler was called once, with Bravo, main's view is `scheduled`, main's thread is Bravo, and the window shows the Scheduled view
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts -g "a thread click replaces a pending view switch"`
