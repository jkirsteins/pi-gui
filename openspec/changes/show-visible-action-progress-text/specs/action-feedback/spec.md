## ADDED Requirements

### Requirement: Rows and the header show the progress text next to the spinner

On the sidebar thread row, the sidebar folder row and the chat header, a shown pending indicator SHALL also show its progress text as visible text next to the spinner, without hovering. The status SHALL keep the progress text as its accessible name. The visible text SHALL be `aria-hidden`, so it is read once. The text SHALL sit left of the controls next to it and SHALL NOT overlap them.

#### Scenario: A slowed archive shows its progress text on the thread row

- **WHEN** main's archive handler is held, the user clicks the Archive button of a thread row, and then moves the pointer off the row by hovering the composer
- **THEN** the row shows visible text "Archiving..." inside its status, the status is named "Archiving...", and the text has `aria-hidden="true"`
- **AND** when the user hovers the row again, the text is still visible and its right edge is at or left of the left edge of the row's action buttons
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/visible-action-progress.spec.ts -g "a slowed archive shows its progress text on the thread row"`

#### Scenario: A slowed project rename shows its progress text on the folder row

- **WHEN** threads are grouped by workspace, main's project rename handler is held, and the user renames the project from its folder row menu
- **THEN** the folder row shows visible text "Renaming..." inside its status, the status is named "Renaming...", and the text has `aria-hidden="true"`
- **AND** the folder name is visible, and the text's right edge is at or left of the left edge of the row's "New thread in <name>" button
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/visible-action-progress.spec.ts -g "a slowed project rename shows its progress text on the folder row"`

#### Scenario: A slowed header pin shows its progress text next to the thread menu

- **WHEN** the sidebar is hidden, main's pin handler is held, and the user pins the open thread from the header's "Thread actions" menu
- **THEN** the header shows visible text "Pinning..." inside its status, the status is named "Pinning...", and the text has `aria-hidden="true"`
- **AND** the text's right edge is at or left of the left edge of the "Thread actions" button
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/visible-action-progress.spec.ts -g "a slowed header pin shows its progress text next to the thread menu"`

### Requirement: Compact controls keep a spinner without visible text

Composer Send/Stop and Attach, attachment thumbnails, queued-message buttons, the Threads section tools and the turn-wait chip SHALL keep showing only the spinner, with the progress text as accessible name and tooltip and no visible text.

#### Scenario: A slowed grouping change shows only a spinner on the Threads section tools

- **WHEN** main's grouping handler is held and the user picks the other grouping from the "Customize Sidebar" menu
- **THEN** the Threads section tools show a status named "Changing grouping..." with a `title` of "Changing grouping..."
- **AND** the Threads section tools contain no visible progress text element (`.action-indicator__label`)
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/visible-action-progress.spec.ts -g "a slowed grouping change shows only a spinner on the Threads section tools"`
