## MODIFIED Requirements

### Requirement: A confirmation can show tabs

The system SHALL draw a confirmation that comes with tabs as a card with a tab strip in place of its message, with the first tab selected, each tab's markdown shown only while its tab is selected, and the "Confirm" option with Send, and Cancel, answering the question from any tab.

#### Scenario: Switching tabs

- **WHEN** a thread is asked to confirm something with tabs "Proposal", "Specs (2 scenarios)" and "Design"
- **THEN** the card shows the three tabs with "Proposal" selected and its text shown, the message is not shown, clicking "Design" shows the design text and hides the proposal text, pressing the left arrow key on the focused tab selects "Specs (2 scenarios)", and ticking "Confirm" and clicking Send answers the question
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "a confirmation with tabs opens on the first tab and switches between them"`

#### Scenario: A very long tab keeps the buttons on screen

- **WHEN** in a 1000x600 window with the spec layout "Folded scenarios", a thread is asked to confirm something with tabs "Proposal", "Specs (20 scenarios)" whose outline has 10 requirements with 2 scenarios each, and "Design" with 300 lines, and the user opens the Specs tab, clicks "Expand all", and later opens the Design tab
- **THEN** after each of these steps the tab strip, the "Confirm" option, Send, Cancel and the message box are fully inside the window and not covered by any other element, without scrolling the page
- **AND** the scenario list scrolls inside the card to its last scenario, the Design tab scrolls inside the card to its last line, and ticking "Confirm" and clicking Send answers the question
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/long-dialogs.spec.ts -g "a design approval card keeps Confirm, Send, Cancel and the message box on screen"`
