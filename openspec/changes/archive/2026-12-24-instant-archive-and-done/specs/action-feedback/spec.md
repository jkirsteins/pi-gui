## ADDED Requirements

### Requirement: Archive and restore from the UI show their result at once

When the user archives a thread from the UI, the window SHALL at once leave it, and every thread main archives with it, out of every thread list, and SHALL move its selection where main will move it. When the user restores a thread from the UI, the window SHALL at once list it outside Archived. Neither action SHALL show a pending indicator. On failure the thread SHALL be back where it was, with the error under its row. The confirm question for an unfinished thread SHALL still come first.

#### Scenario: An archived thread leaves the sidebar at once

- **WHEN** a project has the threads "Keep me" and "Archive me", "Archive me" is the open thread, main's archive handler is held, and the user clicks the Archive button of the "Archive me" row and accepts the confirm question
- **THEN** while the handler is still held, the sidebar shows no row titled "Archive me", and the active sidebar row and the chat header title are "Keep me"
- **AND** 400 ms after the click, no element has a status whose name starts with "Archiving"
- **AND** after the handler is released, main's state gives "Archive me" an `archivedAt` time, and the opened Archived group lists a row titled "Archive me"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts -g "an archived thread leaves the sidebar at once"`

#### Scenario: The window's archive change follows main's rules

- **WHEN** the window's archive change is applied to four states:
  - (a) project P has the threads A, B, C and D; A is open; B was updated before A; C was updated after A and is archived; D was updated last and is waiting to be archived (`archivePending`); A is archived
  - (b) lead L started worker W, W is open, and L is archived
  - (c) the New thread screen is shown, A is the selected thread, B is another thread of the same project, and A is archived
  - (d) A is open and B is archived
- **THEN** in (a), A has `archivePending`, B is the selected thread, the active view is "threads", and the composer draft is empty
- **AND** in (b), L and W both have `archivePending`, the active view is "new-thread", the selected project is L's root project, and no thread is selected
- **AND** in (c), A has `archivePending`, B is the selected thread, and the active view is still "new-thread"
- **AND** in (d), B has `archivePending`, A is still the selected thread, and the active view is "threads"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/state-patches.spec.ts -g "the archive patch hides the archived threads and moves the selection like main"`

#### Scenario: A restored thread is listed at once

- **WHEN** the threads "Restore me" and "Current" exist, "Restore me" is archived, the Archived group is open, main's restore handler is held, and the user clicks the Restore button of the "Restore me" row
- **THEN** while the handler is still held, the sidebar lists a row titled "Restore me" outside the Archived group and none inside it
- **AND** 400 ms after the click, no element has a status whose name starts with "Restoring"
- **AND** after the handler is released, main's state gives "Restore me" no `archivedAt`, and its row is still listed outside the Archived group
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts -g "a restored thread is listed at once"`

#### Scenario: A failed restore goes back to Archived with the error

- **WHEN** the threads "Restore me" and "Current" exist, "Restore me" is archived, the Archived group is open, main's restore handler is held and set to fail with "forced restore failure", the user clicks the Restore button of the "Restore me" row, and the handler is released
- **THEN** the Archived group lists a row titled "Restore me" and the sidebar lists none outside it
- **AND** an alert containing "forced restore failure" is shown directly under that row in the Archived group
- **AND** main's state still gives "Restore me" an `archivedAt` time
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts -g "a failed restore goes back to archived with the error"`

### Requirement: A slow action shows a pending indicator after 150 ms

When an action starts, its control or row SHALL be marked busy at once (`aria-busy="true"`). If it is still pending 150 ms after it started, its row or control SHALL show a pending indicator: a spinner with a status whose accessible name is the action's progress text (for example "Pinning..."). An action that settles within 150 ms SHALL never show the indicator. The indicator and the busy mark SHALL go away when the action settles. Archive and restore from the UI show their result instead.

#### Scenario: A fast action never shows its indicator

- **WHEN** an action starts and settles 100 ms later
- **THEN** its status is pending until it settles and idle afterwards
- **AND** its indicator is never shown
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/action-tracker.spec.ts -g "an action that settles before the delay never shows its indicator"`

#### Scenario: A slow action shows its indicator until it settles

- **WHEN** an action starts and is still pending after 150 ms, and settles 2 s after it started
- **THEN** its indicator is hidden before 150 ms, shown from 150 ms on, and hidden again once the action settles
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/action-tracker.spec.ts -g "an action still pending after the delay shows its indicator until it settles"`

### Requirement: A pending action runs only once

While an action is pending, starting the same action again SHALL run nothing: main SHALL receive no second request, whether the second start comes from a double click, a menu, a row button or a keyboard shortcut. Menu items and buttons for a pending action SHALL be disabled. Other actions, and the same action on another thread or project, SHALL still run. Once the action settles it SHALL be possible to start it again.

#### Scenario: A second start of a pending action runs nothing

- **WHEN** an action with a given identity is pending and the same action is started again, and an action with a different identity is started
- **THEN** the second start reports that it was skipped and its work function is not called
- **AND** the different action runs
- **AND** after the first action settles, the same action can be started and runs
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/action-tracker.spec.ts -g "a second start of a pending action runs nothing"`

#### Scenario: A pending project action is disabled in its menu

- **WHEN** main's detect-icon handler is held, the user chooses "Detect icon again" in a project's menu and opens that menu again
- **THEN** "Detect icon again" is disabled in the reopened menu
- **AND** after release main's detect-icon handler has been called exactly once and the item is enabled the next time the menu opens
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts -g "a pending project action is disabled in its menu"`

### Requirement: Thread row actions give feedback on the row

Thread rename ("Renaming..."), pin ("Pinning..."), unpin ("Unpinning...") and mark as read ("Marking as read...") SHALL use the shared action lifecycle and show their pending indicator and inline error on the thread's sidebar row. Archive and restore SHALL use the shared action lifecycle and show their inline error on the thread's sidebar row, but SHALL show no pending indicator: they show their result at once.

#### Scenario: Mark as read shows progress on the thread row

- **WHEN** main's mark-read handler is held and the user chooses "Mark as read" for an unread thread
- **THEN** while the handler is held the thread's row shows a status whose name starts with "Marking as read"
- **AND** after the release the status is gone and the thread is shown as read
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts -g "mark as read shows progress on the thread row"`

### Requirement: Rows and the header show progress text next to the spinner

On the thread row, the folder row and the chat header, a pending indicator SHALL show its progress text as painted, `aria-hidden` text next to the spinner, without hovering. Several pending actions in one place SHALL show one spinner and the text of the one last in the place's fixed action order, not start order. Each SHALL keep a status named with its text. At every sidebar width, at least 28 px of the text SHALL show, inside the row and left of the nearby controls, without overlapping them.

#### Scenario: Two pending actions on a thread row at the narrowest sidebar show one progress text inside the row

- **WHEN** the sidebar is set to its narrowest width (200 px), main's pin and rename handlers are held, and the user clicks a thread row's Pin button, then renames that thread from its row menu, and hovers the row
- **THEN** the row has a status named "Renaming..." and a status named "Pinning..."
- **AND** the row shows exactly one spinner, which is visible and painted (a screenshot of its box differs from one taken with it hidden), and exactly one progress text, "Pinning..." (pin comes after rename in the fixed thread action order, so its text shows although the rename started later), which is painted and at least 28 px wide or as wide as the whole text
- **AND** the text's left edge is at or right of the row's left edge, its right edge is at or left of the left edge of the row's action buttons, and the thread title is more than 0 px wide
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/visible-action-progress.spec.ts -g "two pending actions on a thread row at the narrowest sidebar show one progress text inside the row"`

#### Scenario: A slowed project rename shows its progress text on the folder row

- **WHEN** the sidebar is set to its narrowest width (200 px), threads are grouped by workspace, main's project rename handler is held, the user renames the project from its folder row menu, and the pointer is moved off the row by hovering the window's top bar
- **THEN** the folder row shows visible text "Renaming..." inside its status, the status is named "Renaming...", and the text has `aria-hidden="true"`
- **AND** the text is painted and at least 28 px wide or as wide as the whole text
- **AND** the folder name is visible and more than 0 px wide, the row's "Run a script" and "New thread in <name>" buttons are hidden, and the text's right edge is at or left of the left edge of the row's "Workspace actions for <name>" button
- **AND** when the user hovers the row, the "New thread in <name>" button is visible, the progress text is hidden, the status named "Renaming..." still shows a visible, painted spinner, and the status's right edge is at or left of the left edge of the "New thread in <name>" button
- **AND** when the pointer is off the row again and keyboard focus enters the row's folder name button with Tab, the "New thread in <name>" button is visible and the progress text is hidden, and pressing Tab once more moves focus to the "New thread in <name>" button
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/visible-action-progress.spec.ts -g "a slowed project rename shows its progress text on the folder row"`

#### Scenario: A slowed header pin shows its progress text next to the thread menu

- **WHEN** the sidebar is hidden, main's pin handler is held, and the user pins the open thread from the header's "Thread actions" menu
- **THEN** the header shows visible text "Pinning..." inside its status, the status is named "Pinning...", and the text has `aria-hidden="true"`
- **AND** the text is painted and at least 28 px wide or as wide as the whole text
- **AND** the text's right edge is at or left of the left edge of the "Thread actions" button
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/visible-action-progress.spec.ts -g "a slowed header pin shows its progress text next to the thread menu"`

## REMOVED Requirements

### Requirement: A slow action shows a pending indicator after a short delay

**Reason**: Archive no longer shows a pending indicator, so the scenario "A slowed archive shows progress on the thread row" no longer holds.

**Migration**: Replaced by "A slow action shows a pending indicator after 150 ms", which keeps the other scenarios unchanged.

### Requirement: A pending action runs once

**Reason**: After the first archive click the row is gone and the shortcut acts on the next thread, so the scenario "Archiving twice while pending calls main once" no longer holds.

**Migration**: Replaced by "A pending action runs only once", which keeps the other scenarios unchanged.

### Requirement: Thread actions give feedback on the thread row

**Reason**: Archive and restore no longer show a pending indicator on the row, so the scenario "Restore and mark as read show progress on the thread row" no longer holds.

**Migration**: Replaced by "Thread row actions give feedback on the row", which keeps the other scenarios unchanged.

### Requirement: Rows and the header show the progress text next to the spinner

**Reason**: An archived row is hidden at once, so the scenarios that hold an archive on a thread row no longer hold.

**Migration**: Replaced by "Rows and the header show progress text next to the spinner", which keeps the other scenarios unchanged.
