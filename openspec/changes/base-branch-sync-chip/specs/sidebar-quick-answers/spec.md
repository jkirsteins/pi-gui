## ADDED Requirements

### Requirement: A replaced card replaces the sidebar quick answer

When a thread's quick-answer card is replaced by another card, the sidebar row SHALL show the quick answer of the new card, with the new card's request id. The sidebar SHALL NOT keep the row entry of the old card, also when the thread is still awaiting an answer.

#### Scenario: The sidebar quick answer follows the replacement card

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card, the user opens the New thread screen and presses the mouse button on "Merge" in the lead's quick answer, the card is replaced by another marked card with the same question and options before the button is released, the user releases the button and then clicks "Not yet"
- **THEN** the sidebar row's quick answer has the replacement card's request id, and the app receives exactly one answer: "Not yet" for the replacement card's request id
- **AND WHEN** the sidebar model is built again from the same session record, with the old card replaced by the new one and the first model passed as the previous model
- **THEN** the row keeps the same session record and its quick answer has the replacement card's request id
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts -g "a changed quick answer is not served from the cached row" && env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "a press on a quick answer does not answer the card that replaces it"`
