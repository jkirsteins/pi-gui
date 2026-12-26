## ADDED Requirements

### Requirement: A sidebar quick answer answers its card, and a Merge keeps the row

While the switch is on, a row with a quick answer SHALL show it after the title: a group named with the card's first title line, one button per option. A click SHALL answer the card without opening the thread. Until the outcome, the group SHALL keep the question, mark the chosen option, disable every option and show a spinner with the option's `quickAnswerProgress` text, else "Answering...". Then the row SHALL change in one step to its final state, and stay listed after a Merge option.

#### Scenario: The quick answer is part of the thread row

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card for ready PR #21, and the user opens the New thread screen
- **THEN** the sidebar has exactly one group named "PR #21 is ready. Merge it?"; it is inside the lead's row element, shows that text and the buttons "Merge and archive", "Merge, keep open" then "Not yet"; its box is inside the row's box and its top is at or below the bottom of the row's title; all three buttons are inside the sidebar's box
- **AND WHEN** the pointer moves to the row's title, then to the group's question text, then off the sidebar
- **THEN** with the pointer on the question text the row matches `:hover` and has the same background color as with the pointer on the title, and that color differs from the row's background color with the pointer off the sidebar
- **AND WHEN** the "Merge and archive" button gets keyboard focus
- **THEN** the row matches `:focus-within`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "the quick answer is part of the thread row"`

#### Scenario: Merge from the sidebar joins the merge queue and closes the card

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card for ready PR #21, the user opens the New thread screen, main's card answer handler runs at once but its reply is held, the user clicks "Merge and archive" in the lead's row, and later the reply is released
- **THEN** while the reply is held: the app state has no pending dialog; the lead's row has the group named "PR #21 is ready. Merge it? Merging and archiving..." with `aria-busy="true"`, "Merge and archive" has `aria-pressed="true"`, all three buttons are disabled, and the progress text "Merging and archiving..." is shown
- **AND** after the release the lead's row is still listed, with no quick-answer group and no progress text; main's state does not mark the lead `archivePending`; the lead has no `archivedAt`; the model got no input after its first reply; and the sidebar's "Merge queue" section has a row for the lead
- **AND** after the user opens the lead thread, its timeline shows exactly one `merge-queued` message and no `merge-approved` message
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "merge from the sidebar joins the merge queue and closes the card"`

#### Scenario: Not yet from the sidebar shows its answer until the card closes

- **WHEN** the switch is on, a lead at stage monitor is offered the merge card, the user opens the New thread screen, main's card answer handler runs at once but its reply is held, the user clicks "Not yet" in the lead's row, and later the reply is released
- **THEN** while the reply is held: the app state has no pending dialog; the lead's row has the group named "PR #21 is ready. Merge it? Answering..." with `aria-busy="true"`, "Not yet" has `aria-pressed="true"`, all three buttons are disabled, and the progress text "Answering..." is shown
- **AND** after the release the lead's row is listed with no quick-answer group and no progress text; every row state recorded from the held state until then shows the progress text, except the last one; and the model got no input after its first reply
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "not yet from the sidebar shows its answer until the card closes"`

## REMOVED Requirements

### Requirement: A sidebar quick answer answers its card

**Reason**: After a Merge option the task now waits in the merge queue, so the row no longer goes at once after "Merge and archive", and the model gets no `merge-approved` message.

**Migration**: See "A sidebar quick answer answers its card, and a Merge keeps the row" in this spec.
