# thread-selection Specification

## Purpose

Makes a click on a thread or a project show it at once, without waiting for Electron's main process, while main still owns the selection.

In these requirements, "held" means a core e2e test has stopped main's handler for a request from answering until the test releases it, and "delayed" means the test makes each call of a handler wait a fixed time before it runs (see `slow-main-test-hook`). "Main's thread" is the `selectedWorkspaceId` and `selectedSessionId` in the state that main answers to the window's state request. "The select-thread handler" is main's handler for `pi-gui:select-session`, and "the select-project handler" is main's handler for `pi-gui:select-workspace`.

## Requirements

### Requirement: The last thread clicked wins

A thread click while an earlier selection waits for main SHALL show its thread at once and SHALL send its request. A click on the thread of the newest pending selection SHALL send nothing. While a newer selection waits, a state from main for an older selection SHALL NOT show the older thread in the header or as the active sidebar row.

#### Scenario: Rapid thread clicks end on the last one without flipping back

- **WHEN** a project has the threads "One", "Two", "Three" and "Four", One is open, the select-thread handler is held, the user clicks Two, Three, Four and Four again in the sidebar, the test starts recording the header title and the active sidebar row's title at every change of the page, and then the handler is released
- **THEN** right after each click, the header title is the title of the thread just clicked
- **AND** the select-thread handler was called exactly 3 times, with Two, Three and Four in that order
- **AND** after release, main's thread is Four, the header title is "Four" and Four's row is the active row
- **AND** every header title and active row title recorded from the release until main's thread is Four is "Four"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts -g "rapid thread clicks end on the last one without flipping back"`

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

### Requirement: The desktop transcript shows the last message without a scroll

When a thread opens, after main sends the whole transcript again, after the window is hidden and shown, and after the window reloads, the transcript SHALL show the thread's last message in view, without any scroll by the user, unless the user scrolled that thread away from the bottom before.

#### Scenario: The last message stays in view after open, a full resend, a hide and show, and a reload

- **WHEN** a thread "Tall" has the replies "tall reply 1" to "tall reply 30", which are taller than the transcript pane, and the user opens it
- **THEN** once the pane's layout is settled, the row with "tall reply 30" lies inside the visible area of the transcript pane, and the test did not scroll the pane
- **AND** the same holds after the window asks main for the whole transcript again (`piApp.resendSelectedTranscript()`), after the window is hidden and shown again, and after the window reloads
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-open-last-message.spec.ts -g "the last message stays in view after open, a full resend, a hide and show, and a reload"`

### Requirement: A thread click shows the cached thread or a loading state at once

When the user opens a thread from the sidebar, the command palette, the workflow board or a thread shortcut, the window SHALL at once mark its sidebar row active and show its title in the header. Until main's history arrives, the transcript SHALL show the thread's cached transcript (see `thread-cache`) with its last message in view, or else the status "Loading history...", and never the previous thread's messages. The window SHALL still send the selection to main.

#### Scenario: A slowed click on a viewed thread shows its cached transcript at once

- **WHEN** a project has the threads "Alpha" and "Bravo", Alpha's transcript has the reply "alpha reply", Bravo's transcript has the replies "bravo reply 1" to "bravo reply 30", which are taller than the transcript pane, the user opened Bravo and then Alpha in this window, the select-thread handler is held, and the user clicks Bravo in the sidebar
- **THEN** while the handler is held, Bravo's sidebar row is the only active row, the header title is "Bravo", the transcript contains "bravo reply 30" and not "alpha reply", it has no "Loading history..." status, the row with "bravo reply 30" lies inside the visible area of the transcript pane once the pane's layout is settled, and main's thread is still Alpha
- **AND** the select-thread handler was called once, with Bravo
- **AND** after release, main's thread is Bravo, the transcript has no "Loading history..." status, and the row with "bravo reply 30" still lies inside the visible area of the pane
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts -g "a slowed click on a viewed thread shows its cached transcript at once"`

#### Scenario: A slowed click on a thread that is not cached shows Loading history and takes typing

- **WHEN** a project has the threads "Alpha" and "Bravo", Alpha's transcript has the reply "alpha reply", Bravo's transcript has the reply "bravo reply", main has saved the draft "saved bravo" for Bravo, Alpha is open, the window has reloaded since Bravo was last opened, the select-thread handler is held, and the user clicks Bravo in the sidebar and at once types "typed" with the keyboard, without focusing anything first
- **THEN** while the handler is held, the header title is "Bravo", the transcript shows the status "Loading history..." and does not contain "alpha reply", the composer area does not have `aria-busy="true"`, and the composer shows "typed"
- **AND** after release, the transcript contains "bravo reply" and has no "Loading history..." status, the composer shows "saved bravo", a new line and "typed", and main's draft for Bravo becomes that same text
- **AND** after release, the composer still has focus, and its `selectionStart` and `selectionEnd` both equal the length of its text, so the caret sits right after "typed"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts -g "a slowed click on a thread that is not cached shows loading history and takes typing"`

### Requirement: Drafts show at once while a thread opens and stay with their own thread

The open thread's draft SHALL be saved to it when another thread or project opens. While a thread opens, the composer SHALL show the core's last draft for it, or an empty text, SHALL NOT be busy, and SHALL take typing and new lines, but SHALL NOT send, stop, change model or add attachments (also by paste or drop) until main has that thread selected; the core decides this. When main's draft arrives, the shared core applies the draft rule of `thread-cache`. The text kept SHALL be saved.

#### Scenario: Drafts show at once and take typing across a slowed switch

- **WHEN** a project has the threads "Draft Alpha" and "Draft Bravo", main has saved the draft "bravo draft" for Draft Bravo, the user opens Draft Bravo and then Draft Alpha in this window and types "alpha draft", the select-thread handler is held, and the user clicks Draft Bravo
- **THEN** while the handler is held, the header title is "Draft Bravo", the composer shows "bravo draft", and the composer area does not have `aria-busy="true"`
- **AND** after the user presses End and types " more" while the handler is still held, the composer shows "bravo draft more"
- **AND** after release, the composer still shows "bravo draft more", and main's draft for Draft Bravo becomes "bravo draft more"
- **AND** when the test then sets main's draft of Draft Alpha to "newer alpha draft" through `piApp.updateComposerDraft`, holds the select-thread handler, and the user clicks Draft Alpha, the composer shows "alpha draft" while the handler is held and "newer alpha draft" after release
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts -g "drafts show at once and take typing across a slowed switch"`

#### Scenario: A send while a thread opens waits until main has the thread

- **WHEN** a project has the threads "Alpha" and "Bravo", the user opened Bravo and then Alpha in this window, the select-thread handler is held, the user clicks Bravo, types "for bravo" and presses Enter
- **THEN** while the handler is held, the composer still shows "for bravo", and main's submit handler (`pi-gui:submit-composer`) was not called
- **AND** while the handler is still held, after Shift+Enter and typing "line 2", the composer shows "for bravo", a new line and "line 2"
- **AND** while the handler is still held, after the test clears the composer, types "/thinking" and presses Enter on the first option of the options menu, main's thinking handler (`pi-gui:set-session-thinking-level`) was not called, the composer still shows "/thinking", and the options menu is still shown
- **AND** while the handler is still held, after the test clears the composer, types "/status" and presses Enter with the "/status" suggestion selected, the submit handler was still not called and the composer shows "/status"; the test then clears the composer and types "for bravo", Shift+Enter and "line 2" again
- **AND** while the handler is still held, after a PNG file is dropped on the composer surface, main's add-attachments handler (`pi-gui:add-composer-attachments`) was not called and the composer shows no attachment
- **AND** after release, when the user presses Enter again, Bravo's transcript shows "for bravo" and "line 2", the submit handler was called once, and Alpha's transcript does not contain "for bravo"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts -g "a send while a thread opens waits until main has the thread"`

#### Scenario: A draft typed just before a project click stays with its thread

- **WHEN** the projects "alpha" and "beta" are open, alpha has the thread "Draft Alpha" with the saved draft "old saved draft", beta has no threads, Draft Alpha is open, the select-project handler is held, and the user types "unsaved alpha edit" into the composer and at once clicks beta's folder row, before the draft save fires
- **THEN** while the handler is held, beta's folder row is active
- **AND** after release and after the user opens Draft Alpha again, the composer shows "unsaved alpha edit" and main's draft is "unsaved alpha edit"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts -g "a draft typed just before a project click stays with its thread"`

#### Scenario: A failed click back to the open thread restores its draft

- **WHEN** a project has the threads "Draft Alpha" and "Draft Bravo", main has saved the draft "saved alpha draft" for Draft Alpha, the user opened Draft Bravo and then Draft Alpha in this window, the select-thread handler is held and set to fail with "forced thread failure", the user clicks Draft Bravo and then Draft Alpha in the sidebar, and the handler is released
- **THEN** while the handler was held, after the second click, the composer showed "saved alpha draft" and the composer area did not have `aria-busy="true"`
- **AND** after release, an alert containing "forced thread failure" is shown, the header title is "Draft Alpha", and main's thread is Draft Alpha
- **AND** the composer shows "saved alpha draft", and main's draft is "saved alpha draft"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts -g "a failed click back to the open thread restores its draft"`
