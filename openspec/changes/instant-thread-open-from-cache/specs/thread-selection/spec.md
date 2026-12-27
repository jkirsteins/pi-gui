## MODIFIED Requirements

### Requirement: The last thread clicked wins

A thread click while an earlier selection waits for main SHALL show its thread at once and SHALL send its request. A click on the thread of the newest pending selection SHALL send nothing. While a newer selection waits, a state from main for an older selection SHALL NOT show the older thread in the header or as the active sidebar row.

#### Scenario: Rapid thread clicks end on the last one without flipping back

- **WHEN** a project has the threads "One", "Two", "Three" and "Four", One is open, the select-thread handler is held, the user clicks Two, Three, Four and Four again in the sidebar, the test starts recording the header title and the active sidebar row's title at every change of the page, and then the handler is released
- **THEN** right after each click, the header title is the title of the thread just clicked
- **AND** the select-thread handler was called exactly 3 times, with Two, Three and Four in that order
- **AND** after release, main's thread is Four, the header title is "Four" and Four's row is the active row
- **AND** every header title and active row title recorded from the release until main's thread is Four is "Four"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts -g "rapid thread clicks end on the last one without flipping back"`

## ADDED Requirements

### Requirement: A thread switch does not wait for other window actions

While the window's own action holds the action queue, main SHALL run its select-thread request outside the queue, apply the window's view from the answer, and not change which window runs an action. Otherwise main SHALL run it through the queue, so no other window's action runs during it. Selections of one window SHALL run in click order; the last click wins. A queued action ending after a later click SHALL NOT move the window back unless it selects a thread.

#### Scenario: A thread click answers while a slow slash command runs

- **WHEN** a project has an extension whose command "/wait" waits 6 seconds before it ends, and the threads "Alpha" and "Bravo", Bravo's transcript has the reply "bravo reply", Alpha is open, the user sends "/wait" in Alpha's composer, and 300 ms later clicks Bravo in the sidebar
- **THEN** within 2 seconds of the click, main's thread is Bravo and the transcript contains "bravo reply", while the command still runs
- **AND** 8 seconds after the click, after the command ended, main's thread is still Bravo and the header title is "Bravo"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/instant-thread-selection.spec.ts -g "a thread click answers while a slow slash command runs"`

#### Scenario: Overlapping selections of one window end on the last click and leave no action owner

- **WHEN** unit tests drive `WindowOwner` with fake windows and a fake state owner, in the cases (a) to (d): (a) a selection of Bravo whose main-side work waits on a test gate, then a selection of Charlie, then the gate opens; (b) a selection whose work waits on a gate, then a queued action of the same window that starts while it waits, then the selection's gate opens and then the action's; (c) a queued action of a second window that waits on a gate, then a selection of the first window
- **THEN** in (a) Charlie's work starts only after Bravo's ended, and the window's main-side thread is Charlie at the end
- **AND** in (b), after both ended, activating the second window applies at once (the fake state owner's `handleWindowActivation` is called)
- **AND** in (c) the selection's work starts only after the second window's action ended
- **AND** (d) with no action running, a selection of the first window whose work waits on a gate, then a queued action of the second window: the action starts only after the selection ended, and the second window's main-side thread is not the selected one
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/window-owner-selection.spec.ts`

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

## REMOVED Requirements

### Requirement: A thread click shows the thread at once

**Reason**: Replaced by "A thread click shows the cached thread or a loading state at once". A viewed thread now shows its cached transcript instead of "Loading history...".

**Migration**: None. The test "a slowed thread click switches at once and loads its history" is replaced by the two scenarios of the new requirement.

### Requirement: Drafts stay with their own thread

**Reason**: Replaced by "Drafts show at once while a thread opens and stay with their own thread". The composer is no longer empty, busy and closed to typing while a thread opens.

**Migration**: None. The tests "drafts stay with their own thread across a slowed switch" and "a click back to the open thread keeps the composer busy until main settles" are replaced by the scenarios of the new requirement.
