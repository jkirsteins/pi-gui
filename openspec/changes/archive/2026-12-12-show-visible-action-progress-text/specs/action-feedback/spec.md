## ADDED Requirements

### Requirement: Rows and the header show the progress text next to the spinner

On the thread row, the folder row and the chat header, a pending indicator SHALL show its progress text as painted, `aria-hidden` text next to the spinner, without hovering. Several pending actions in one place SHALL show one spinner and the text of the one last in the place's fixed action order, not start order. Each SHALL keep a status named with its text. At every sidebar width, at least 28 px of the text SHALL show, inside the row and left of the nearby controls, without overlapping them.

#### Scenario: A slowed archive shows its progress text on the thread row

- **WHEN** main's archive handler is held, the user clicks the Archive button of a thread row, and then moves the pointer off the row by hovering the composer
- **THEN** the row shows visible text "Archiving..." inside its status, the status is named "Archiving...", and the text has `aria-hidden="true"`
- **AND** the text is painted: a screenshot of the text's box differs from one taken with the text hidden, and the box is at least 28 px wide or as wide as the whole text
- **AND** when the user hovers the row again, the text is still visible and painted, and its right edge is at or left of the left edge of the row's action buttons
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/visible-action-progress.spec.ts -g "a slowed archive shows its progress text on the thread row"`

#### Scenario: Two pending actions on a thread row at the narrowest sidebar show one progress text inside the row

- **WHEN** the sidebar is set to its narrowest width (200 px), main's archive and pin handlers are held, and the user clicks the row's Archive button and then its Pin button, and hovers the row
- **THEN** the row has a status named "Pinning..." and a status named "Archiving..."
- **AND** the row shows exactly one spinner, which is visible and painted (a screenshot of its box differs from one taken with it hidden), and exactly one progress text, "Archiving..." (archive comes after pin in the fixed thread action order, so its text shows although Pin started later), which is painted and at least 28 px wide or as wide as the whole text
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

### Requirement: Compact controls keep a spinner without visible text

Composer Send/Stop and Attach, attachment thumbnails, queued-message buttons, the Threads section tools and the turn-wait chip SHALL keep showing only the spinner, with the progress text as accessible name and tooltip and no visible text.

#### Scenario: A slowed grouping change shows only a spinner on the Threads section tools

- **WHEN** main's grouping handler is held and the user picks the other grouping from the "Customize Sidebar" menu
- **THEN** the Threads section tools show a status named "Changing grouping..." with a `title` of "Changing grouping...", and that status contains a visible spinner (`.action-indicator__spinner`) that is painted: a screenshot of its box differs from one taken with it hidden
- **AND** the Threads section tools contain no visible progress text element (`.action-indicator__label`)
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/visible-action-progress.spec.ts -g "a slowed grouping change shows only a spinner on the Threads section tools"`
