# sidebar-quick-answers Specification

## Purpose

TBD - created by archiving change sidebar-quick-answers. Update Purpose after archive.

## Requirements

### Requirement: Only a lone marked two-option select is a quick answer

An extension SHALL mark a select card by passing `quickAnswer: true` in the `ctx.ui.select` options. The mark SHALL reach the app's pending dialog record. A thread SHALL have a quick answer only when its one pending dialog is a marked select with two options. An `ask_user` card is unmarked. The lifecycle plugin SHALL mark the merge card and the archive card.

#### Scenario: Only a lone marked two-option select qualifies

- **WHEN** the quick-answer logic is given these pending dialog lists: one marked select with options "Merge" and "Not yet"; one unmarked select with two options; one marked select with three options; one marked select with two options plus one confirm; one confirm; one input; an empty list; and no list
- **THEN** the result for the first list is that select dialog, and the result for every other list is undefined
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/question-dialogs.spec.ts --grep "only a lone marked two-option select is a quick answer"`

### Requirement: The sidebar row answers its quick answer

While the switch is on, a row with a quick answer SHALL show a group directly under it, named and labelled with the card's first title line, with one button per option in order. A button SHALL answer the card with its option through the in-thread card's respond call, with no confirm step. The answer SHALL close the card in the sidebar and in the thread. A button click SHALL NOT open the thread or change the screen.

#### Scenario: Merge from the sidebar sends merge-approved and closes the card

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card for ready PR #21, and the user opens the New thread screen
- **THEN** the lead's row is followed by the group named "PR #21 is ready. Merge it?", which shows that text and the buttons "Merge" then "Not yet"; the group's top is 0 to 8 px below the row's bottom, and both buttons are inside the sidebar's box
- **AND WHEN** the user clicks "Merge" in that group
- **THEN** the group is removed, the New thread screen is still shown, and the model's next input is the user message "The user approved merging PR #21 from the merge card. Merge it now."; after the user then opens the lead thread, its timeline shows exactly one `merge-approved` message, and the answered card's request id is no longer among the thread's pending dialogs (the lead may offer a new merge card after the approved turn, because the PR is still ready)
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "merge from the sidebar sends merge-approved and closes the card"`

#### Scenario: A press on a quick answer does not answer the card that replaces it

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card, the user opens the New thread screen and presses the mouse button on "Merge" in the lead's quick answer, the card is replaced by another marked card with the same question and options before the button is released, the user releases the button and then clicks "Not yet"
- **THEN** the app receives exactly one answer: "Not yet" for the replacement card's request id
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "a press on a quick answer does not answer the card that replaces it"`

#### Scenario: Archive task from the sidebar archives the lead

- **WHEN** the switch is on, a lead at stage done is offered the archive card, the user opens the New thread screen, the lead's row is followed by the group named "Task done. Archive this thread?" with the buttons "Archive task" then "Keep open", and the user clicks "Archive task" in that group
- **THEN** the lead session gets an `archivedAt` time, the app state has no pending dialog, the New thread screen is still shown, and the sidebar has no group named "Task done. Archive this thread?"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "archive task from the sidebar archives the lead"`

### Requirement: The quick answer is hidden where the card shows or the row is folded

The quick-answer area SHALL NOT show for the thread open in the main view (the Threads screen is shown and the row is the selected thread). It SHALL NOT show for a row listed under a collapsed folder. A click on the row outside the area SHALL still open the thread and SHALL NOT answer the card.

#### Scenario: Hidden for the open thread and in a collapsed folder

- **WHEN** the switch is on, threads are grouped by project, and a lead at stage monitor is offered the merge card while its thread is open; then the user opens the New thread screen; pins the lead; collapses the lead's folder; unpins the lead, and while the unpin is in progress the row stays listed in the collapsed folder with its "Unpinning" status; the unpin finishes; the user expands the folder; then clicks the lead row's title
- **THEN** while the lead is open, the card named "PR #21 is ready. Merge it?" is visible and the sidebar has no group of that name; on the New thread screen the group is visible under the lead's row; while the unpin is in progress the lead's row is listed in the collapsed folder and the sidebar has no such group; after the unpin finishes the row is no longer listed and the sidebar still has no such group; after the expand the group is visible under the lead's row again; after the click on the title the lead thread is open, its card is visible, the sidebar has no such group, and the app state still has exactly one pending dialog
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "the quick answer is hidden for the open thread and in a collapsed folder"`

### Requirement: An experimental switch turns quick answers on

Settings > Experimental features SHALL show a switch named "Answer simple questions from the sidebar". It SHALL be off by default. While it is off, no row SHALL show a quick-answer area. Searching Settings for "quick" or "answers" SHALL find the Experimental features page.

#### Scenario: With the switch off a pending merge card stays out of the sidebar

- **WHEN** on a fresh profile a lead at stage monitor is offered the merge card, the user opens the New thread screen, then opens Settings, types "quick" and then "answers" into "Search settings", opens Experimental features, turns the switch on, closes Settings (which shows the lead thread again), and opens the New thread screen
- **THEN** before Settings opens, the lead's row has `data-sidebar-indicator="waiting"` and the sidebar has no group named "PR #21 is ready. Merge it?"; for each search word the "Settings sections" navigation lists exactly one button, "Experimental features"; the switch is unchecked before the click and checked after it; after the New thread screen opens, the group named "PR #21 is ready. Merge it?" is visible under the lead's row
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "with the switch off a pending merge card stays out of the sidebar"`

### Requirement: A replaced card replaces the sidebar quick answer

When a thread's quick-answer card is replaced by another card, the sidebar row SHALL show the quick answer of the new card, with the new card's request id. The sidebar SHALL NOT keep the row entry of the old card, also when the thread is still awaiting an answer.

#### Scenario: The sidebar quick answer follows the replacement card

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card, the user opens the New thread screen and presses the mouse button on "Merge" in the lead's quick answer, the card is replaced by another marked card with the same question and options before the button is released, the user releases the button and then clicks "Not yet"
- **THEN** the sidebar row's quick answer has the replacement card's request id, and the app receives exactly one answer: "Not yet" for the replacement card's request id
- **AND WHEN** the sidebar model is built again from the same session record, with the old card replaced by the new one and the first model passed as the previous model
- **THEN** the row keeps the same session record and its quick answer has the replacement card's request id
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts -g "a changed quick answer is not served from the cached row" && env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "a press on a quick answer does not answer the card that replaces it"`
