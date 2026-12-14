## MODIFIED Requirements

### Requirement: The sidebar row answers its quick answer

While the switch is on, a row with a quick answer SHALL show it in the row element after the title: a group named with the card's first title line, one button per option. A click SHALL answer the card, with no confirm step, without opening the thread. Until the outcome lands, the group SHALL keep the question, mark the chosen option, disable both, and show a spinner with the option's `quickAnswerProgress` text, else "Answering...". Then the row SHALL change in one step to its final state.

#### Scenario: The quick answer is part of the thread row

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card for ready PR #21, and the user opens the New thread screen
- **THEN** the sidebar has exactly one group named "PR #21 is ready. Merge it?"; it is inside the lead's row element, shows that text and the buttons "Merge" then "Not yet"; its box is inside the row's box and its top is at or below the bottom of the row's title; both buttons are inside the sidebar's box
- **AND WHEN** the pointer moves to the row's title, then to the group's question text, then off the sidebar
- **THEN** with the pointer on the question text the row matches `:hover` and has the same background color as with the pointer on the title, and that color differs from the row's background color with the pointer off the sidebar
- **AND WHEN** the "Merge" button gets keyboard focus
- **THEN** the row matches `:focus-within`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "the quick answer is part of the thread row"`

#### Scenario: Merge from the sidebar sends merge-approved and closes the card

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card for ready PR #21, the lead's reply to the merge approval is held, the task state file is set to stage done (as the lead's set_stage does when it merges), the user opens the New thread screen and clicks "Merge" in the lead's row, and later the held reply is released
- **THEN** while the reply is held: the model's latest input is the user message "The user approved merging PR #21 from the merge card. Merge it now."; the app state has no pending dialog for the lead; the lead's row has the group named "PR #21 is ready. Merge it? Merging..." with `aria-busy="true"`, "Merge" has `aria-pressed="true"`, "Merge" and "Not yet" are disabled, and the group shows the visible text "Merging..."; the row's stage badge changes to "Merged" while the group still shows "Merging..."
- **AND** after the release the lead's row shows the stage badge "Merged" and the group named exactly "Task done. Archive this thread?" with enabled buttons "Archive task" then "Keep open", and no "Merging..." text; a recorder of the row's state started before the release records only the held state and then this final state; the New thread screen is still shown; after the user opens the lead thread, its timeline shows exactly one `merge-approved` message
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "merge from the sidebar sends merge-approved and closes the card"`

#### Scenario: A press on a quick answer does not answer the card that replaces it

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card, the user opens the New thread screen and presses the mouse button on "Merge" in the lead's quick answer, the card is replaced by another marked card with the same question and options before the button is released, the user releases the button and then clicks "Not yet"
- **THEN** the app receives exactly one answer: "Not yet" for the replacement card's request id
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "a press on a quick answer does not answer the card that replaces it"`

#### Scenario: Archive task from the sidebar archives the lead

- **WHEN** the switch is on, a lead at stage done is offered the archive card, the user opens the New thread screen, the next task archive is held with the test hook, the user clicks "Archive task" in the lead's row, and later the held archive is released
- **THEN** while the archive is held: the app state has no pending dialog; the lead has no `archivedAt`; the lead's row has the group named "Task done. Archive this thread? Archiving..." with `aria-busy="true"`, "Archive task" has `aria-pressed="true"`, both buttons are disabled, and the group shows the visible text "Archiving..."
- **AND** after the release the lead session has an `archivedAt` time, the sidebar lists no row for the lead, a recorder of the row's state started before the release records only the held state and then the row's absence, and the New thread screen is still shown
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "archive task from the sidebar archives the lead"`

#### Scenario: Keep open from the sidebar shows its answer until the card closes

- **WHEN** the switch is on, a lead at stage done is offered the archive card, the user opens the New thread screen, main's quick-answer handler runs at once but its reply is held, the user clicks "Keep open" in the lead's row, and later the reply is released
- **THEN** while the reply is held: the app state has no pending dialog; the lead's row has the group named "Task done. Archive this thread? Answering..." with `aria-busy="true"`, "Keep open" has `aria-pressed="true"`, both buttons are disabled, and the group shows the visible text "Answering..."
- **AND** after the release the lead's row is listed with no quick-answer group and no "Answering..." text, a recorder of the row's state started before the release records only the held state and then this final state, the task state file has `archiveOffer` "kept", and the lead has no `archivedAt`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "keep open from the sidebar shows its answer until the card closes"`

### Requirement: The quick answer is hidden where the card shows or the row is folded

The quick-answer area SHALL NOT show for the thread open in the main view (the Threads screen is shown and the row is the selected thread). It SHALL NOT show for a row listed under a collapsed folder. A click on the row outside the area SHALL still open the thread and SHALL NOT answer the card.

#### Scenario: Hidden for the open thread and in a collapsed folder

- **WHEN** the switch is on, threads are grouped by project, and a lead at stage monitor is offered the merge card while its thread is open; then the user opens the New thread screen; pins the lead; collapses the lead's folder; unpins the lead, and while the unpin is in progress the row stays listed in the collapsed folder with its "Unpinning" status; the unpin finishes; the user expands the folder; then clicks the lead row's title
- **THEN** while the lead is open, the card named "PR #21 is ready. Merge it?" is visible and the sidebar has no group of that name; on the New thread screen the group is visible in the lead's row; while the unpin is in progress the lead's row is listed in the collapsed folder and the sidebar has no such group; after the unpin finishes the row is no longer listed and the sidebar still has no such group; after the expand the group is visible in the lead's row again; after the click on the title the lead thread is open, its card is visible, the sidebar has no such group, and the app state still has exactly one pending dialog
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "the quick answer is hidden for the open thread and in a collapsed folder"`

### Requirement: An experimental switch turns quick answers on

Settings > Experimental features SHALL show a switch named "Answer simple questions from the sidebar". It SHALL be off by default. While it is off, no row SHALL show a quick-answer area. Searching Settings for "quick" or "answers" SHALL find the Experimental features page.

#### Scenario: With the switch off a pending merge card stays out of the sidebar

- **WHEN** on a fresh profile a lead at stage monitor is offered the merge card, the user opens the New thread screen, then opens Settings, types "quick" and then "answers" into "Search settings", opens Experimental features, turns the switch on, closes Settings (which shows the lead thread again), and opens the New thread screen
- **THEN** before Settings opens, the lead's row has `data-sidebar-indicator="waiting"` and the sidebar has no group named "PR #21 is ready. Merge it?"; for each search word the "Settings sections" navigation lists exactly one button, "Experimental features"; the switch is unchecked before the click and checked after it; after the New thread screen opens, the group named "PR #21 is ready. Merge it?" is visible in the lead's row
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "with the switch off a pending merge card stays out of the sidebar"`

## ADDED Requirements

### Requirement: A failed quick answer shows the failure in the row and asks again

When the runtime fails to take a sidebar answer, the card SHALL stay open and the row SHALL show the question again. When the task archive that "Archive task" asked for fails, the lifecycle plugin SHALL offer the archive card again. In both cases the sidebar's answer SHALL fail with the error, and the row SHALL show it as an alert directly after its quick-answer group.

#### Scenario: A failed archive from the sidebar shows the failure and the question again

- **WHEN** the switch is on, a lead at stage done is offered the archive card, the user opens the New thread screen, the next task archive is held with the test hook, the user clicks "Archive task" in the lead's row, the held archive is released with the failure "forced archive failure", and then the user clicks "Archive task" in the lead's row again with no hook set
- **THEN** while the archive is held the lead's row has the group with `aria-busy="true"` and the visible text "Archiving..."
- **AND** after the failing release the lead has no `archivedAt`; the lead's row has the group named exactly "Task done. Archive this thread?", its `data-request-id` differs from the first card's request id, its buttons "Archive task" and "Keep open" are enabled, and an alert containing "forced archive failure" is directly after the group inside the row
- **AND** after the second click the lead session has an `archivedAt` time and the sidebar lists no row for the lead
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "a failed archive from the sidebar shows the failure and the question again"`

#### Scenario: A runtime failure of a sidebar answer keeps the card and asks again

- **WHEN** the switch is on, a lead at stage done is offered the archive card, the user opens the New thread screen, the test hook makes main's next runtime call that answers a card fail with "forced runtime failure", the user clicks "Keep open" in the lead's row, and then clicks "Keep open" in the lead's row again
- **THEN** after the first click the app state still has exactly one pending dialog, with the first card's request id; the lead's row has the group named exactly "Task done. Archive this thread?" with that `data-request-id` and enabled buttons "Archive task" and "Keep open"; and an alert containing "forced runtime failure" is directly after the group inside the row
- **AND** after the second click the app state has no pending dialog, the row has no quick-answer group, and the task state file has `archiveOffer` "kept"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "a runtime failure of a sidebar answer keeps the card and asks again"`
