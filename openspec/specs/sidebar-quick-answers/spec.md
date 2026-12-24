# sidebar-quick-answers Specification

## Purpose

TBD - created by archiving change sidebar-quick-answers. Update Purpose after archive.

## Requirements

### Requirement: The quick answer is hidden where the card shows or the row is folded

The quick-answer area SHALL NOT show for the thread open in the main view (the Threads screen is shown and the row is the selected thread). It SHALL NOT show for a row listed under a collapsed folder. A click on the row outside the area SHALL still open the thread and SHALL NOT answer the card.

#### Scenario: Hidden for the open thread and in a collapsed folder

- **WHEN** the switch is on, threads are grouped by project, and a lead at stage monitor is offered the merge card while its thread is open; then the user opens the New thread screen; pins the lead; collapses the lead's folder; unpins the lead, and while the unpin is in progress the row stays listed in the collapsed folder with its "Unpinning" status; the unpin finishes; the user expands the folder; then clicks the lead row's title
- **THEN** while the lead is open, the card named "PR #21 is ready. Merge it?" is visible and the sidebar has no group of that name; on the New thread screen the group is visible in the lead's row; while the unpin is in progress the lead's row is listed in the collapsed folder and the sidebar has no such group; after the unpin finishes the row is no longer listed and the sidebar still has no such group; after the expand the group is visible in the lead's row again; after the click on the title the lead thread is open, its card is visible, the sidebar has no such group, and the app state still has exactly one pending dialog
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "the quick answer is hidden for the open thread and in a collapsed folder"`

### Requirement: An experimental switch turns quick answers on

Settings > Experimental features SHALL show a switch named "Answer simple questions from the sidebar and phone notifications". It SHALL be off by default. Main SHALL keep the switch in its saved app state, so the sidebar and the phone push read the same value. While it is off, no row SHALL show a quick-answer area and no phone push SHALL carry a quick answer. Searching Settings for "quick" or "answers" SHALL find the Experimental features page.

#### Scenario: With the switch off a pending merge card stays out of the sidebar

- **WHEN** on a fresh profile a lead at stage monitor is offered the merge card, the user opens the New thread screen, then opens Settings, types "quick" and then "answers" into "Search settings", opens Experimental features, turns the switch "Answer simple questions from the sidebar and phone notifications" on, closes Settings (which shows the lead thread again), and opens the New thread screen
- **THEN** before Settings opens, the lead's row has `data-sidebar-indicator="waiting"` and the sidebar has no group named "PR #21 is ready. Merge it?"; for each search word the "Settings sections" navigation lists exactly one button, "Experimental features"; the switch is unchecked before the click and checked after it; after the click the app state's `quickAnswers` is true; after the New thread screen opens, the group named "PR #21 is ready. Merge it?" is visible in the lead's row
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "with the switch off a pending merge card stays out of the sidebar"`

### Requirement: A replaced card replaces the sidebar quick answer

When a thread's quick-answer card is replaced by another card, the sidebar row SHALL show the quick answer of the new card, with the new card's request id. The sidebar SHALL NOT keep the row entry of the old card, also when the thread is still awaiting an answer.

#### Scenario: The sidebar quick answer follows the replacement card

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card, the user opens the New thread screen and presses the mouse button on "Merge and archive" in the lead's quick answer, the card is replaced by another marked card with the same question and options before the button is released, the user releases the button and then clicks "Not yet"
- **THEN** the sidebar row's quick answer has the replacement card's request id, and the app receives exactly one answer: "Not yet" for the replacement card's request id
- **AND WHEN** the sidebar model is built again from the same session record, with the old card replaced by the new one and the first model passed as the previous model
- **THEN** the row keeps the same session record and its quick answer has the replacement card's request id
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts -g "a changed quick answer is not served from the cached row" && env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "a press on a quick answer does not answer the card that replaces it"`

### Requirement: Only a lone marked select with two or three options is a quick answer

An extension SHALL mark a select card by passing `quickAnswer: true` in the `ctx.ui.select` options. The mark SHALL reach the app's pending dialog record. A thread SHALL have a quick answer only when its one pending dialog is a marked select with two or three options. An `ask_user` card is unmarked. The lifecycle plugin SHALL mark the merge card. A sidebar button answers with its option alone: it carries no typed text.

#### Scenario: Only a lone marked select with two or three options qualifies

- **WHEN** the quick-answer logic is given these pending dialog lists: one marked select with options "Merge and archive", "Merge, keep open" and "Not yet"; one marked select with options "Yes" and "No"; one unmarked select with two options; one marked select with four options; one marked select with two options plus one confirm; one confirm; one input; an empty list; and no list
- **THEN** the result for each of the first two lists is its select dialog, and the result for every other list is undefined
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/question-dialogs.spec.ts --grep "only a lone marked select with two or three options is a quick answer"`

### Requirement: A sidebar quick answer button answers its card

While the switch is on, a row with a quick answer SHALL show it in the row after the title: a group named with the card's first title line, one button per option. A click SHALL answer the card without opening the thread. Until the outcome lands, the group SHALL keep the question, mark the chosen option, disable all options, and show a spinner with the option's `quickAnswerProgress` text, else "Answering...". Then the row SHALL change in one step to its final state.

#### Scenario: The quick answer is part of the thread row

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card for ready PR #21, and the user opens the New thread screen
- **THEN** the sidebar has exactly one group named "PR #21 is ready. Merge it?"; it is inside the lead's row element, shows that text and the buttons "Merge and archive", "Merge, keep open" then "Not yet"; its box is inside the row's box and its top is at or below the bottom of the row's title; all three buttons are inside the sidebar's box
- **AND WHEN** the pointer moves to the row's title, then to the group's question text, then off the sidebar
- **THEN** with the pointer on the question text the row matches `:hover` and has the same background color as with the pointer on the title, and that color differs from the row's background color with the pointer off the sidebar
- **AND WHEN** the "Merge and archive" button gets keyboard focus
- **THEN** the row matches `:focus-within`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "the quick answer is part of the thread row"`

#### Scenario: Merge from the sidebar sends merge-approved and closes the card

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card for ready PR #21, the lead's reply to the merge approval is held, the user opens the New thread screen and clicks "Merge, keep open" in the lead's row; later the held reply is released and the lead merges and calls set_stage with stage done, and the lead's last reply after that call is held; and later that last reply is released
- **THEN** while the reply is held: the model's latest input is the user message "The user approved merging PR #21 from the merge card. Merge it now."; the app state has no pending dialog; the lead's row has the group named "PR #21 is ready. Merge it? Merging..." with `aria-busy="true"`, "Merge, keep open" has `aria-pressed="true"`, all three buttons are disabled, and the progress text "Merging..." is shown
- **AND** while the last reply is held: the model's latest input is the result of the set_stage call, the lead's status is running, the task state's stage is done, the lead's row shows the stage badge "Merged" and still has the group named "PR #21 is ready. Merge it? Merging..." with `aria-busy="true"`, the buttons "Merge and archive", "Merge, keep open" and "Not yet" all disabled, and the progress text "Merging..." shown
- **AND** after the last reply is released the lead's status is not running, the lead's row shows the stage badge "Merged", has no quick-answer group and shows no progress text; every row state recorded from the first held state until then shows the progress text "Merging...", except the last one; the lead has no `archivedAt`; the New thread screen is still shown; after the user opens the lead thread, its timeline shows exactly one `merge-approved` message
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "merge from the sidebar sends merge-approved and closes the card"`

#### Scenario: Merge and archive from the sidebar shows progress until the row leaves the list

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card for ready PR #21, the lead's reply to the merge approval is held, the next task archive is held with the test hook, the user opens the New thread screen and clicks "Merge and archive" in the lead's row; the held reply is released, the lead merges and calls set_stage with stage done, and the lead's last reply after that call is held; that last reply is released, the run ends and the app holds the task archive the lifecycle plugin asks for; and later the held archive is released
- **THEN** while the reply is held the lead's row has the group named "PR #21 is ready. Merge it? Merging and archiving..." with `aria-busy="true"`, "Merge and archive" has `aria-pressed="true"`, all three buttons are disabled, and the progress text "Merging and archiving..." is shown
- **AND** while the last reply is held the model's latest input is the result of the set_stage call, the lead's status is running, the task state's stage is done, and the lead's row still shows that group, busy, with the three buttons disabled and the progress text "Merging and archiving..."
- **AND** while the archive is held the lead's run has ended (its status is not running), the task state's stage is done, the lead has no `archivedAt`, and the lead's row still shows that group, busy, with the progress text "Merging and archiving..."
- **AND** after the archive is released the lead has an `archivedAt` time, the sidebar lists no row for the lead, every row state recorded from the held reply until then shows the progress text, except the last one, which is the row's absence; and the New thread screen is still shown
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "merge and archive from the sidebar shows progress until the row leaves the list"`

#### Scenario: Not yet from the sidebar shows its answer until the card closes

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card, the user opens the New thread screen, main's card answer handler runs at once but its reply is held, the user clicks "Not yet" in the lead's row, and later the reply is released
- **THEN** while the reply is held: the app state has no pending dialog; the lead's row has the group named "PR #21 is ready. Merge it? Answering..." with `aria-busy="true"`, "Not yet" has `aria-pressed="true"`, all three buttons are disabled, and the progress text "Answering..." is shown
- **AND** after the release the lead's row is listed with no quick-answer group and no progress text; every row state recorded from the held state until then shows the progress text, except the last one; and the model got no input after its first reply
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "not yet from the sidebar shows its answer until the card closes"`

### Requirement: A failed quick answer shows the failure in the row

When the runtime fails to take a sidebar answer, the card SHALL stay open and the row SHALL show the question again. When the task archive that "Merge and archive" led to fails, the thread SHALL stay listed and the row SHALL return to normal, with no question. In both cases the row SHALL show the error as an alert inside the row.

#### Scenario: A runtime failure of a sidebar answer keeps the card and asks again

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card, the user opens the New thread screen, the test hook makes main's next runtime call that answers a card fail with "forced runtime failure", the user clicks "Not yet" in the lead's row, and then clicks "Not yet" in the lead's row again
- **THEN** after the first click the app state still has exactly one pending dialog, with the first card's request id; the lead's row has the group named exactly "PR #21 is ready. Merge it?" with that `data-request-id` and its three buttons enabled; and an alert containing "forced runtime failure" is directly after the group inside the row
- **AND** after the second click the app state has no pending dialog and the row has no quick-answer group
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "a runtime failure of a sidebar answer keeps the card and asks again"`

#### Scenario: A failed archive after Merge and archive shows the failure in the row

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card for ready PR #21, the next task archive is held with the test hook, the user opens the New thread screen and clicks "Merge and archive" in the lead's row, the lead merges and calls set_stage with stage done, its run ends, the app holds the task archive, and the held archive is released with the failure "forced archive failure"
- **THEN** the lead has no `archivedAt`; the lead's row is listed with the stage badge "Merged", no quick-answer group and no progress text; and an alert containing "forced archive failure" is inside the lead's row
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "a failed archive after merge and archive shows the failure in the row"`
