## MODIFIED Requirements

### Requirement: A record is drawn collapsed and read-only

A record SHALL be a box of the kind `question` (see transcript-event-boxes). While the question is open, it SHALL show the first line, "Waiting for your answer" and the content (the rest of the title and the message as markdown, or the tabs), with no toggle and no option list. Once closed, it SHALL collapse to the first line and the outcome. Expanded, it SHALL show the content as asked and every option, with the chosen one marked. A record SHALL have no control that answers.

#### Scenario: Collapsed, expanded and after relaunch

- **WHEN** a thread asks to choose between "Red" and "Blue" with a markdown context and the user picks "Blue", then asks to confirm with a markdown message and the two tabs "Proposal" and "Design" and the user clicks Cancel, then asks the same choice again and the user clicks Dismiss, and then the app is relaunched
- **THEN** while each card is open, the newest record shows the question's first line, "Waiting for your answer", and the context, or for the confirmation the two tabs with "Proposal" selected and its text, and that record has `data-event-kind` "question", no toggle and no option list
- **AND** after each answer the record's heading is exactly the question's first line and its outcome is exactly "Blue", then "Cancel", then "Not answered", with no body shown
- **AND** expanding the first record shows the context's heading and bold text formatted and both options with only "Blue" marked as chosen; expanding the confirmation record shows the tabs "Proposal" and "Design" with "Proposal" selected and its text, a click on "Design" shows the design text, and "Confirm" and "Cancel" are listed with only "Cancel" marked as chosen
- **AND** no record has a button named after an option, "Confirm", "Cancel" or "Dismiss"
- **AND** after the relaunch the three records show again, collapsed, with the same outcomes, and the expanded confirmation record shows both tabs
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-records.spec.ts -g "an answered question is kept in the thread, collapsed, and survives relaunch"`
