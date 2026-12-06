## ADDED Requirements

### Requirement: A confirmation can show tabs

The system SHALL draw a confirmation that comes with tabs as a card with a tab strip in place of its message, with the first tab selected, each tab's markdown shown only while its tab is selected, and Confirm and Cancel answering the question from any tab.

#### Scenario: Switching tabs

- **WHEN** a thread is asked to confirm something with tabs "Proposal", "Specs (2 scenarios)" and "Design"
- **THEN** the card shows the three tabs with "Proposal" selected and its text shown, the message is not shown, clicking "Design" shows the design text and hides the proposal text, pressing the left arrow key on the focused tab selects "Specs (2 scenarios)", and clicking Confirm answers the question
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "a confirmation with tabs opens on the first tab and switches between them"`

#### Scenario: A very long tab keeps the buttons on screen

- **WHEN** in a 1000x600 window a thread is asked to confirm something whose second tab is 300 lines long, and the user opens that tab
- **THEN** the tab strip, Confirm, Cancel and the message box are fully inside the window, the tab scrolls inside the card to its last line, and clicking Confirm answers the question
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/long-dialogs.spec.ts -g "a very long tab keeps the tabs, buttons and message box on screen"`

### Requirement: A question card shows formatted markdown

The system SHALL render the markdown of a question card's message and tabs as formatted text, never showing markdown syntax as literal characters, and SHALL size its headings to fit the card: no smaller than the card's text and no larger than 18px.

#### Scenario: A spec in a tab

- **WHEN** a confirmation's tab holds markdown with headings of levels 1 to 4, a bulleted list with bold words, and inline code
- **THEN** the tab shows them as headings, a list, bold text and code, the visible text contains no "#", "**" or backtick characters, and every heading's font size is at least the card text's size and at most 18px
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "tab markdown is formatted, with headings sized for the card"`

### Requirement: An extension can attach tabs to a confirmation

The system SHALL pass the tabs an extension gives in the options of a confirmation to the question, and SHALL drop all of them, keeping the message, when they are not a list of 1 to 8 tabs that each have a non-empty label and markdown text.

#### Scenario: Tabs reach the question

- **WHEN** an extension asks to confirm something with a message and two tabs
- **THEN** the question has the message and both tabs with their labels and markdown, in order
- **Verified by:** `node --test --test-name-pattern "tabs given to confirm reach the question" packages/pi-sdk-driver/test/confirm-tabs.test.mts`

#### Scenario: Malformed tabs are dropped

- **WHEN** an extension asks to confirm something with tabs that are not a list, an empty list, nine tabs, or a tab with an empty label or no markdown
- **THEN** the question has the message and no tabs
- **Verified by:** `node --test --test-name-pattern "malformed tabs are dropped and the message is kept" packages/pi-sdk-driver/test/confirm-tabs.test.mts`
