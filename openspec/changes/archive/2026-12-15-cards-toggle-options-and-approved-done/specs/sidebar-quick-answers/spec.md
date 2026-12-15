## ADDED Requirements

### Requirement: Only a lone marked select with two or three options is a quick answer

An extension SHALL mark a select card by passing `quickAnswer: true` in the `ctx.ui.select` options. The mark SHALL reach the app's pending dialog record. A thread SHALL have a quick answer only when its one pending dialog is a marked select with two or three options. An `ask_user` card is unmarked. The lifecycle plugin SHALL mark the merge card. A sidebar button answers with its option alone: it carries no typed text.

#### Scenario: Only a lone marked select with two or three options qualifies

- **WHEN** the quick-answer logic is given these pending dialog lists: one marked select with options "Merge and archive", "Merge, keep open" and "Not yet"; one marked select with options "Yes" and "No"; one unmarked select with two options; one marked select with four options; one marked select with two options plus one confirm; one confirm; one input; an empty list; and no list
- **THEN** the result for each of the first two lists is its select dialog, and the result for every other list is undefined
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/question-dialogs.spec.ts --grep "only a lone marked select with two or three options is a quick answer"`

### Requirement: A sidebar quick answer button answers its card

While the switch is on, a row with a quick answer SHALL show a group directly under it, named and labelled with the card's first title line, with one button per option in order. A button SHALL answer the card with its option through the in-thread card's respond call, with no confirm step. The answer SHALL close the card in the sidebar and in the thread. A button click SHALL NOT open the thread or change the screen.

#### Scenario: Merge from the sidebar sends merge-approved and closes the card

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card for ready PR #21, and the user opens the New thread screen
- **THEN** the lead's row is followed by the group named "PR #21 is ready. Merge it?", which shows that text and the buttons "Merge and archive", "Merge, keep open" then "Not yet"; the group's top is 0 to 8 px below the row's bottom, and all three buttons are inside the sidebar's box
- **AND WHEN** the user clicks "Merge, keep open" in that group
- **THEN** the group is removed, the New thread screen is still shown, and the model's next input is the user message "The user approved merging PR #21 from the merge card. Merge it now."; after the user then opens the lead thread, its timeline shows exactly one `merge-approved` message, and the answered card's request id is no longer among the thread's pending dialogs (the lead may offer a new merge card after the approved turn, because the PR is still ready)
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "merge from the sidebar sends merge-approved and closes the card"`

## MODIFIED Requirements

### Requirement: A replaced card replaces the sidebar quick answer

When a thread's quick-answer card is replaced by another card, the sidebar row SHALL show the quick answer of the new card, with the new card's request id. The sidebar SHALL NOT keep the row entry of the old card, also when the thread is still awaiting an answer.

#### Scenario: The sidebar quick answer follows the replacement card

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card, the user opens the New thread screen and presses the mouse button on "Merge and archive" in the lead's quick answer, the card is replaced by another marked card with the same question and options before the button is released, the user releases the button and then clicks "Not yet"
- **THEN** the sidebar row's quick answer has the replacement card's request id, and the app receives exactly one answer: "Not yet" for the replacement card's request id
- **AND WHEN** the sidebar model is built again from the same session record, with the old card replaced by the new one and the first model passed as the previous model
- **THEN** the row keeps the same session record and its quick answer has the replacement card's request id
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts -g "a changed quick answer is not served from the cached row" && env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "a press on a quick answer does not answer the card that replaces it"`

## REMOVED Requirements

### Requirement: Only a lone marked two-option select is a quick answer

**Reason**: The merge card now has three options. The rule moves to "Only a lone marked select with two or three options is a quick answer", and the lifecycle plugin no longer marks an archive card, which is removed.

**Migration**: The unit test "only a lone marked two-option select is a quick answer" is renamed "only a lone marked select with two or three options is a quick answer" and gets the new cases.

### Requirement: The sidebar row answers its quick answer

**Reason**: The archive card it answered is removed (task-archive). The rule moves, unchanged, to "A sidebar quick answer button answers its card", with the merge card's new options.

**Migration**: The test "archive task from the sidebar archives the lead" is deleted. The test "merge from the sidebar sends merge-approved and closes the card" keeps its name and uses the new option labels. The scenario "A press on a quick answer does not answer the card that replaces it" is not carried over, because "The sidebar quick answer follows the replacement card" runs the same test and checks the same answer; that test keeps its name and uses the new labels.
