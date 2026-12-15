## ADDED Requirements

### Requirement: A card's options toggle, and a tick never answers

Every question card above a thread's message box SHALL show its options one per row with a checkbox mark; a confirmation shows the one option "Confirm". A click or Space on an option SHALL tick it, or untick it when it is ticked. Ticking one option SHALL untick the others. A tick SHALL NOT answer the card. Dismiss, and Cancel on a confirmation, SHALL close the card without an answer as before.

#### Scenario: Ticking and unticking

- **WHEN** a thread's scripted model calls `ask_user` with the options "Postgres", "SQLite" and "Files", and the user clicks "Postgres", then "SQLite", then "SQLite" again
- **AND** in a second thread the scripted model calls the project tool `approve_design`, which asks the confirmation "Approve design: Kept" and logs what it returned, and the user clicks "Confirm" twice
- **THEN** the `ask_user` card shows three rows with the role checkbox; after the first click only "Postgres" has `aria-checked` "true", after the second only "SQLite", and after the third none; Send is disabled before the first click and after the third
- **AND** the confirmation card shows one row "Confirm", with `aria-checked` "true" after the first click and "false" after the second
- **AND** both cards are still open, the model received no request in either thread after its card opened, and the tool's log is empty
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-toggle.spec.ts -g "a click ticks and unticks an option and never answers"`

### Requirement: A card has a text field and a Send button

Under its options a question card SHALL show a text field with the placeholder "Add more context, if you want..." and a Send button. Send SHALL be disabled while no option is ticked and the field is empty. Tab SHALL reach every option, the field and Send, and Enter in the field SHALL send.

#### Scenario: Keyboard alone

- **WHEN** a thread's scripted model calls `ask_user` with the options "Postgres" and "SQLite", focus is put on the "Postgres" row, and the user presses Tab, then Space, then Tab, types "small data" and presses Enter
- **THEN** after Space "SQLite" has `aria-checked` "true" and "Postgres" has "false", the second Tab puts focus in the text field, and after Enter the card is closed and the next model request holds the `ask_user` result naming "SQLite" and a user message "small data"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-toggle.spec.ts -g "options can be ticked and sent with the keyboard alone"`

### Requirement: Send answers with the ticked option and passes on the text

Send with a ticked option SHALL answer the card with it. Text typed with it SHALL reach the thread that asked: the extension gets it when the card takes a note, otherwise it is the user's message. In a running thread that message SHALL reach the turn before the answer, so the model reads both in one request; in an idle thread it is sent after the answer. The message box SHALL keep its draft.

#### Scenario: Option and text together

- **WHEN** the message box holds the draft "draft text", a thread's scripted model calls `ask_user` with the options "Postgres" and "SQLite", and the user ticks "SQLite", types "keep it small" in the card and clicks Send
- **AND** the model then calls the project tool `approve_design`, which asks the confirmation "Approve design: Kept" with two tabs and logs what it returned, and the user ticks "Confirm", types "rename the flag" and clicks Send
- **THEN** after each Send the card closes, and the next model request holds the tool's result followed by a user message with the typed text: first a result naming "SQLite" and the message "keep it small", then the result of `approve_design` and the message "rename the flag"
- **AND** the tool's log holds exactly one entry, approved, and the message box still holds "draft text"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-toggle.spec.ts -g "send delivers the ticked option and the typed text together"`

### Requirement: Send with text alone is a reply

Send with text and no option ticked SHALL close the card without an answer and deliver the text as the user's reply, as a reply typed in the message box is. In an idle thread the card closes first and the text is then sent as a new message. The card's action SHALL NOT run.

#### Scenario: Text alone

- **WHEN** a thread's scripted model calls `ask_user` with the options "Postgres" and "SQLite", and the user types "neither, use files" in the card with no option ticked and clicks Send
- **AND** the model then calls the project tool `approve_design`, and the user types "not like this" with no option ticked and clicks Send
- **THEN** after each Send the card closes; the `ask_user` result says the question was closed without an answer, and the same model request holds the user message "neither, use files"
- **AND** the tool's log holds exactly one entry, not approved, and the next model request holds the user message "not like this"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-toggle.spec.ts -g "text alone closes the card unanswered and reaches the thread as a reply"`

### Requirement: An extension can take the typed text with the answer

An extension SHALL be able to pass a function `onNote` in the options of `ctx.ui.select`. The question SHALL then be marked `takesNote` for the app. When the user sends a ticked option with text on that card, the system SHALL call `onNote` with the text before `select` returns the option, and SHALL NOT also deliver the text as a message. A select without `onNote` and a confirmation SHALL NOT be marked.

#### Scenario: The note reaches the extension before the answer

- **WHEN** an extension asks a choice with the options "A" and "B" and an `onNote` function that records its argument and whether `select` has returned, and the host answers with "B" and the note "why"; then the extension asks the same choice without `onNote`, and a confirmation
- **THEN** the first question is marked `takesNote`, `onNote` was called once with "why" before `select` returned "B"; the second question and the confirmation are not marked
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/question-notes.test.mts "a note reaches the extension before the answer"'`

## MODIFIED Requirements

### Requirement: Long questions and prompts keep their buttons on screen

The system SHALL keep the answer controls of a question card (its text field, Send, and Dismiss or Cancel) and the buttons of a text prompt inside the window however long its message, title or list of options is, by scrolling the long part inside the card or dialog. A question card SHALL also leave the message box on screen.

#### Scenario: Confirmation with a very long message

- **WHEN** in a 1000x600 window a thread is asked to confirm something whose message is 150 lines long
- **THEN** the "Confirm" option, the card's text field, Send, Cancel and the message box are fully inside the window, the message scrolls inside the card to its last line, and ticking "Confirm" and clicking Send answers the question
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/long-dialogs.spec.ts -g "a very long confirmation keeps its buttons and the message box on screen"`

#### Scenario: Choice with many options

- **WHEN** in a 1000x600 window a thread is asked to pick one of 80 options
- **THEN** the card's text field, Send, Dismiss and the message box are fully inside the window, the options scroll inside the card, and the last option can be scrolled to, ticked and sent
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/long-dialogs.spec.ts -g "a choice with many options keeps Dismiss and the message box on screen"`

#### Scenario: Text prompt with a very long title

- **WHEN** in a 1000x600 window a thread is asked for a line of text with a title of several thousand characters
- **THEN** the dialog is no taller than the window, Cancel and Submit are fully inside the window, and typing a value and clicking Submit answers the prompt with that value
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/long-dialogs.spec.ts -g "a text prompt with a very long title keeps its buttons on screen"`

#### Scenario: Editor prompt with a very long title and value

- **WHEN** in a 1000x600 window a thread is asked to edit text with a title of several thousand characters and a 500-line initial value
- **THEN** the dialog is no taller than the window, Cancel and Submit are fully inside the window, and clicking Submit answers the prompt with the initial value
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/long-dialogs.spec.ts -g "an editor prompt with a very long title and value keeps its buttons on screen"`

### Requirement: A confirmation can show tabs

The system SHALL draw a confirmation that comes with tabs as a card with a tab strip in place of its message, with the first tab selected, each tab's markdown shown only while its tab is selected, and the "Confirm" option with Send, and Cancel, answering the question from any tab.

#### Scenario: Switching tabs

- **WHEN** a thread is asked to confirm something with tabs "Proposal", "Specs (2 scenarios)" and "Design"
- **THEN** the card shows the three tabs with "Proposal" selected and its text shown, the message is not shown, clicking "Design" shows the design text and hides the proposal text, pressing the left arrow key on the focused tab selects "Specs (2 scenarios)", and ticking "Confirm" and clicking Send answers the question
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "a confirmation with tabs opens on the first tab and switches between them"`

#### Scenario: A very long tab keeps the buttons on screen

- **WHEN** in a 1000x600 window a thread is asked to confirm something whose second tab is 300 lines long, and the user opens that tab
- **THEN** the tab strip, the "Confirm" option, Send, Cancel and the message box are fully inside the window, the tab scrolls inside the card to its last line, and ticking "Confirm" and clicking Send answers the question
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/long-dialogs.spec.ts -g "a very long tab keeps the tabs, buttons and message box on screen"`

### Requirement: A question cut off by pi-gui stopping is asked again after launch

When pi-gui launches, the system SHALL send each thread one message about its marked questions that no user message follows. The message SHALL name each question, say that the user did not answer or close it and that nothing was approved, and tell the agent to call the tool that asked it again (`set_stage` for an approval). The system SHALL NOT answer any card itself, and SHALL send at most one message per mark. A tick or text that was not sent SHALL NOT be kept.

#### Scenario: Killed with a choice open

- **WHEN** a thread's scripted model calls the project tool `pick_db`, which asks the choice "Which database?" with the options "Postgres" and "SQLite", the user ticks "SQLite" and types "half done" in the card without sending, and while the card is open the app's process group is killed with SIGKILL and the app is launched again with the same profile, with no user input
- **THEN** the scripted model receives exactly one request whose last message is a user message that contains "Which database?", "Postgres", "did not answer" and "set_stage"; the model calls `pick_db` again and the card "Which database?" is shown in the thread with no option ticked and an empty text field; and after the user ticks "Postgres" and clicks Send the next model request ends with the tool result "picked Postgres"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/reask-after-restart.spec.ts -g "a choice open when the app is killed is asked again after launch"`

#### Scenario: Quit with an approval open

- **WHEN** a thread's scripted model calls the project tool `approve_design`, which asks the confirmation "Approve design: Kept" and logs what the confirmation returned, the app quits normally while the card is open and is launched again, the model calls `approve_design` again on the message it gets, the user ticks "Confirm" on the new card and clicks Send, and then the app quits normally and is launched again and the user sends "say barrier" in the thread
- **THEN** after the first launch the scripted model receives exactly one request whose last message is a user message that contains "Approve design: Kept" and "Nothing was approved"; the tool's log holds exactly two entries, not approved for the first card and approved for the second; and when "say barrier" is answered, the model has received exactly one request for the thread since the second launch, and it holds "say barrier"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/reask-after-restart.spec.ts -g "an approval open when the app quits is asked again once and only a new card approves"`

#### Scenario: A question the thread moved past is not asked again

- **WHEN** a thread's transcript holds the user message "start", the question record q1, the user message "go on", the question record q2, and an assistant message, and the marks list q1, q2 and q3, where q3 has no record
- **THEN** only q2 is picked to be asked again, and with no marks nothing is picked
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/cut-off-questions.spec.ts -g "a cut-off question is asked again only when no user message follows it"`

