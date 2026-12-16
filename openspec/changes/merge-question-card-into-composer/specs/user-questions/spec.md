## ADDED Requirements

### Requirement: A card and the message box share one border and one input

A question card SHALL be drawn at the top of the thread's message box, inside its one border, and the message box SHALL keep all its parts. The card SHALL have no text field and no Send button. The message box's text field and send button SHALL answer the card. Tab SHALL reach the options, Dismiss or Cancel, then the text field, where Enter sends. Without a card, the message box SHALL work as before.

#### Scenario: One border, one text field, one send button

- **WHEN** a thread's scripted model calls `ask_user` with the options "Postgres" and "SQLite"
- **THEN** the element `composer-surface` contains the card (`[data-question-card]`), the text field `composer` and the button `send`
- **AND** the card contains no `textarea`, no `input`, no element `question-card-send` and no button named "Send"; its computed top, left and right border widths are "0px"; the computed border width of `composer-surface` is not "0px"
- **AND** the composer footer (`footer.composer`) contains exactly one `textarea`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-toggle.spec.ts -g "the card and the message box share one border, one text field and one send button"`

#### Scenario: Keyboard alone

- **WHEN** a thread's scripted model calls `ask_user` with the options "Postgres" and "SQLite", focus is put on the "Postgres" row, and the user presses Tab, then Space, then Tab, then Tab, types "small data" and presses Enter
- **THEN** after Space "SQLite" has `aria-checked` "true" and "Postgres" has "false"; the second Tab puts focus on Dismiss and the third on the text field `composer`
- **AND** after Enter the card is closed, the text field `composer` is empty, and the next model request ends with the `ask_user` result "picked SQLite" and the user message "small data"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-toggle.spec.ts -g "options can be ticked and sent with the keyboard alone"`

#### Scenario: Without a card the message box works as before

- **WHEN** a thread's scripted model calls `ask_user` with the options "Postgres" and "SQLite", the user ticks "Postgres" and clicks the send button, and the model ends its turn with "Done."
- **THEN** `composer-surface` contains no `[data-question-card]`, the send button is labelled "Send message" and is disabled while the text field is empty
- **AND** after the user types "hello" and presses Enter the text field is empty and the next model request ends with the user message "hello"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-toggle.spec.ts -g "without a card the message box sends as before"`

### Requirement: A ticked option counts as input for the send button

While a question card is open in the message box, a ticked option, typed text, an attachment or an annotation SHALL count as input. While the thread runs, the send button SHALL be "Send message" when there is input and "Stop run" when there is none. While the thread is idle and there is no input, the send button SHALL be "Send message" and disabled. Without an open card, the rules of the message box do not change.

#### Scenario: An option alone in a running thread sends, it does not stop

- **WHEN** a thread's scripted model calls `ask_user` with the options "Postgres" and "SQLite" and the text field is empty; the user ticks "SQLite", unticks it, ticks it again, and clicks the send button
- **THEN** before the first tick and after the untick the send button is labelled "Stop run"; after each tick it is labelled "Send message" and enabled
- **AND** after the click the card is closed, and the next model request ends with the `ask_user` result "picked SQLite" with no user message after it
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-toggle.spec.ts -g "a ticked option alone sends instead of stopping a running thread"`

### Requirement: Attachments and annotations go with the answer

Sending a card from the message box SHALL deliver its attachments and annotations with its text, on the text's route. Annotations go in front of the text, as in a normal message. When the card takes a note, the note SHALL get the text and annotations, and the attachments SHALL reach the thread as a user message on that route. They SHALL leave the message box once delivered, and stay when delivery fails.

#### Scenario: Option, text and a file in a running thread

- **WHEN** a thread's scripted model calls `ask_user` with the options "Postgres" and "SQLite", the user drops the file "notes.txt" on the message box, ticks "SQLite", types "see the notes" and clicks the send button
- **THEN** the card closes, the message box is empty and shows no attachment
- **AND** the next model request ends with the `ask_user` result "picked SQLite" followed by one user message whose text contains "notes.txt" and "see the notes"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-toggle.spec.ts -g "in a running thread a ticked option, text and a file reach the model in one request"`

#### Scenario: Option and a file in an idle thread

- **WHEN** the user sends "start idle ask", the scripted model ends its turn, and then a project extension opens the choice "Which database?" with the options "Postgres" and "SQLite" without waiting, and logs what it returned
- **AND** the user drops the file "notes.txt" on the message box, ticks "SQLite" and clicks the send button with no text typed
- **THEN** the card closes and the message box shows no attachment, the extension's log holds exactly "SQLite", and the next model request ends with a user message whose text contains "notes.txt"
- **AND** the extension logged its answer before the model request that holds "notes.txt" was made
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-toggle.spec.ts -g "in an idle thread a ticked option and a file are sent after the answer"`

#### Scenario: A file alone is a reply

- **WHEN** a thread's scripted model calls `ask_user` with the options "Postgres" and "SQLite", the text field is empty, and the user drops the file "notes.txt" on the message box with no option ticked
- **THEN** before the drop the send button is labelled "Stop run", and after the drop it is labelled "Send message" and enabled
- **AND** after the user clicks it the card closes and the message box shows no attachment; the `ask_user` result says the question was closed without an answer, and the same model request holds a user message whose text contains "notes.txt"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-toggle.spec.ts -g "a file alone closes the card unanswered and reaches the thread as a reply"`

#### Scenario: Option and an annotation in an idle thread

- **WHEN** the user sends "start idle ask", the scripted model ends its turn with the reply "Asking about the database.", and then a project extension opens the choice "Which database?" with the options "Postgres" and "SQLite" without waiting, and logs what it returned
- **AND** the user selects "the database" in that reply, adds it to the chat with the comment "only the small one", ticks "Postgres" and clicks the send button with no text typed
- **THEN** the card closes, the element `annotation-chip` is gone, and the extension's log holds exactly "Postgres"
- **AND** the next model request ends with a user message whose text starts with "<annotation>" and contains "the database" and "only the small one"
- **AND** the extension logged its answer before the model request that holds "only the small one" was made
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-toggle.spec.ts -g "in an idle thread a ticked option and an annotation are sent after the answer"`

#### Scenario: An annotation alone is a reply

- **WHEN** the user sends "start idle ask", the scripted model ends its turn with the reply "Asking about the database.", and then a project extension opens the choice "Which database?" with the options "Postgres" and "SQLite" without waiting, and logs what it returned
- **AND** with no option ticked and no text typed, the user selects "the database" in that reply and adds it to the chat with the comment "ask me later"
- **THEN** before the annotation is added the send button is labelled "Send message" and is disabled, and after it is added the button is labelled "Send message" and is enabled
- **AND** after the user clicks it the card closes, the element `annotation-chip` is gone, the extension's log holds exactly one entry with no choice, and the next model request ends with a user message whose text starts with "<annotation>" and contains "the database" and "ask me later"
- **AND** the extension logged that the card closed before the model request that holds "ask me later" was made
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-toggle.spec.ts -g "in an idle thread an annotation alone closes the card unanswered and is sent as a reply"`

#### Scenario: A card that takes a note gets the text, and the files go as a user message

- **WHEN** main answers a select that takes a note with the option "A", the text "why" and the attachments of a message box that holds one file, first for a running thread and then for an idle thread
- **THEN** for the running thread main first queues one literal steer with empty text and that file, then answers with the value "A" and the note "why"
- **AND** for the idle thread main first answers with the value "A" and the note "why", then sends one literal user message with empty text and that file
- **AND** in both cases the message box's attachments are empty afterwards; and when the queue write is refused for the running thread, the card is not answered and the file stays in the message box
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/composer-submit-recovery.spec.ts -g "a card that takes a note gets the text, and its files go as the user's message"`

## MODIFIED Requirements

### Requirement: A question is a card, not a modal

The system SHALL draw a confirmation or a choice requested for a thread as a card at the top of that thread's message box, inside the message box's border, without covering the thread or taking the keyboard, and SHALL keep drawing text prompts (input and editor) as modals.

#### Scenario: Confirmation with a long message

- **WHEN** a thread is asked to confirm something with a markdown message
- **THEN** a card in the composer footer shows the title and the rendered message, no modal or backdrop is shown, and the message box still takes typing
- **AND** after the user clears the message box, ticking "Confirm" and clicking the send button closes the card
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts`

#### Scenario: Confirmation without a message

- **WHEN** a thread is asked to confirm something with a title only, first idle and then running
- **THEN** the card shows the title, and it shows the text "or type a reply below" neither while the thread is idle nor while it is running
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts`

#### Scenario: Text prompt

- **WHEN** a thread is asked for a line of text
- **THEN** it is shown as a modal dialog and no question card is shown
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts`

#### Scenario: Which prompts are questions

- **WHEN** a thread has confirm, select, input and editor prompts open
- **THEN** confirm and select are questions, the oldest question is the card and the oldest text prompt is the modal
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/question-dialogs.spec.ts`

### Requirement: Long questions and prompts keep their buttons on screen

The system SHALL keep the answer controls of a question card (its options, and Dismiss or Cancel), the message box and its send button, and the buttons of a text prompt inside the window however long its message, title or list of options is, by scrolling the long part inside the card or dialog.

#### Scenario: Confirmation with a very long message

- **WHEN** in a 1000x600 window a thread is asked to confirm something whose message is 150 lines long
- **THEN** the "Confirm" option, Cancel, the message box and its send button are fully inside the window, the message scrolls inside the card to its last line, and ticking "Confirm" and clicking the send button answers the question
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/long-dialogs.spec.ts -g "a very long confirmation keeps its buttons and the message box on screen"`

#### Scenario: Choice with many options

- **WHEN** in a 1000x600 window a thread is asked to pick one of 80 options
- **THEN** Dismiss, the message box and its send button are fully inside the window, the options scroll inside the card, and the last option can be scrolled to, ticked and sent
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

The system SHALL draw a confirmation that comes with tabs as a card with a tab strip in place of its message, with the first tab selected, each tab's markdown shown only while its tab is selected, and the "Confirm" option and Cancel. Ticking "Confirm" and sending from the message box, or Cancel, SHALL answer the question from any tab.

#### Scenario: Switching tabs

- **WHEN** a thread is asked to confirm something with tabs "Proposal", "Specs (2 scenarios)" and "Design"
- **THEN** the card shows the three tabs with "Proposal" selected and its text shown, the message is not shown, clicking "Design" shows the design text and hides the proposal text, pressing the left arrow key on the focused tab selects "Specs (2 scenarios)", and ticking "Confirm" and clicking the send button answers the question
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "a confirmation with tabs opens on the first tab and switches between them"`

#### Scenario: A very long tab keeps the buttons on screen

- **WHEN** in a 1000x600 window with the spec layout "Folded scenarios", a thread is asked to confirm something with tabs "Proposal", "Specs (20 scenarios)" whose outline has 10 requirements with 2 scenarios each, and "Design" with 300 lines, and the user opens the Specs tab, clicks "Expand all", and later opens the Design tab
- **THEN** after each of these steps the tab strip, the "Confirm" option, Cancel, the message box and its send button are fully inside the window and not covered by any other element, without scrolling the page
- **AND** the scenario list scrolls inside the card to its last scenario, the Design tab scrolls inside the card to its last line, and ticking "Confirm" and clicking the send button answers the question
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/long-dialogs.spec.ts -g "a design approval card keeps Confirm, Send, Cancel and the message box on screen"`

### Requirement: A question cut off by pi-gui stopping is asked again after launch

When pi-gui launches, the system SHALL send each thread one message about its marked questions that no user message follows. The message SHALL be a thread message from pi-gui, with no thread behind it. It SHALL name each question, say that the user did not answer or close it and that nothing was approved, and tell the agent to call the tool that asked it again (`set_stage` for an approval). The system SHALL NOT answer any card itself, and SHALL send at most one message per mark. A tick that was not sent SHALL NOT be kept.

#### Scenario: Killed with a choice open

- **WHEN** a thread's scripted model calls the project tool `pick_db`, which asks the choice "Which database?" with the options "Postgres" and "SQLite", the user ticks "SQLite" without sending, and while the card is open the app's process group is killed with SIGKILL and the app is launched again with the same profile, with no user input
- **THEN** the scripted model receives exactly one request whose last message is a user message that contains "Which database?", "Postgres", "did not answer" and "set_stage"; the model calls `pick_db` again and the card "Which database?" is shown in the thread with no option ticked; and after the user ticks "Postgres" and clicks the send button the next model request ends with the tool result "picked Postgres"
- **AND** with the thread selected, its transcript has a `thread-message-row` element whose `message-project-origin` element reads "From pi-gui", the expanded row has no `thread-message-open` button, and no `.timeline-item__bubble` element contains "did not answer"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/reask-after-restart.spec.ts -g "a choice open when the app is killed is asked again after launch"`

#### Scenario: Quit with an approval open

- **WHEN** a thread's scripted model calls the project tool `approve_design`, which asks the confirmation "Approve design: Kept" and logs what the confirmation returned, the app quits normally while the card is open and is launched again, the model calls `approve_design` again on the message it gets, the user ticks "Confirm" on the new card and clicks Send, and then the app quits normally and is launched again and the user sends "say barrier" in the thread
- **THEN** after the first launch the scripted model receives exactly one request whose last message is a user message that contains "Approve design: Kept" and "Nothing was approved"; the tool's log holds exactly two entries, not approved for the first card and approved for the second; and when "say barrier" is answered, the model has received exactly one request for the thread since the second launch, and it holds "say barrier"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/reask-after-restart.spec.ts -g "an approval open when the app quits is asked again once and only a new card approves"`

#### Scenario: A question the thread moved past is not asked again

- **WHEN** a thread's transcript holds the user message "start", the question record q1, the user message "go on", the question record q2, and an assistant message, and the marks list q1, q2 and q3, where q3 has no record
- **THEN** only q2 is picked to be asked again, and with no marks nothing is picked
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/cut-off-questions.spec.ts -g "a cut-off question is asked again only when no user message follows it"`

### Requirement: A card's options toggle, and a tick never answers

Every question card in a thread's message box SHALL show its options one per row with a checkbox mark; a confirmation shows the one option "Confirm". A click or Space on an option SHALL tick it, or untick it when it is ticked. Ticking one option SHALL untick the others. A tick SHALL NOT answer the card. Dismiss, and Cancel on a confirmation, SHALL close the card without an answer as before.

#### Scenario: Ticking and unticking

- **WHEN** a thread's scripted model calls `ask_user` with the options "Postgres", "SQLite" and "Files", and the user clicks "Postgres", then "SQLite", then "SQLite" again
- **AND** in a second thread the scripted model calls the project tool `approve_design`, which asks the confirmation "Approve design: Kept" and logs what it returned, and the user clicks "Confirm" twice
- **THEN** the `ask_user` card shows three rows with the role checkbox; after the first click only "Postgres" has `aria-checked` "true", after the second only "SQLite", and after the third none
- **AND** the confirmation card shows one row "Confirm", with `aria-checked` "true" after the first click and "false" after the second
- **AND** both cards are still open, the model received no request in either thread after its card opened, and the tool's log is empty
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-toggle.spec.ts -g "a click ticks and unticks an option and never answers"`

### Requirement: Send answers with the ticked option and passes on the text

Sending from the message box with a ticked option SHALL answer the card with it. Text typed in the message box SHALL reach the thread that asked: the extension gets it when the card takes a note, otherwise it is the user's message. In a running thread that message SHALL reach the turn before the answer, so the model reads both in one request; in an idle thread it is sent after the answer. After the card closes, the message box SHALL be empty.

#### Scenario: Option and text together

- **WHEN** a thread's scripted model calls `ask_user` with the options "Postgres" and "SQLite", and the user ticks "SQLite", types "keep it small" in the message box and clicks the send button
- **AND** the model then calls the project tool `approve_design`, which asks the confirmation "Approve design: Kept" with two tabs and logs what it returned, and the user ticks "Confirm", types "rename the flag" in the message box and clicks the send button
- **THEN** after each send the card closes and the message box is empty, and the next model request holds the tool's result followed by a user message with the typed text: first a result naming "SQLite" and the message "keep it small", then the result of `approve_design` and the message "rename the flag"
- **AND** the tool's log holds exactly one entry, approved
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-toggle.spec.ts -g "send delivers the ticked option and the typed text together"`

#### Scenario: Option and text in an idle thread

- **WHEN** the user sends "start idle ask", the scripted model ends its turn, and then a project extension opens the choice "Which database?" with the options "Postgres" and "SQLite" without waiting, and logs what it returned
- **AND** the user ticks "SQLite", types "use the small one" in the message box and clicks the send button
- **THEN** before the tick the send button is labelled "Send message" and is disabled
- **AND** after the send the card closes and the message box is empty, the extension's log holds exactly "SQLite", and the next model request ends with the user message "use the small one"
- **AND** the extension logged its answer before the model request that holds "use the small one" was made
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-toggle.spec.ts -g "in an idle thread send delivers the ticked option and then the typed text"`

### Requirement: Send with text alone is a reply

Sending from the message box with text and no option ticked SHALL close the card without an answer and deliver the text as the user's reply, in a running and in an idle thread. In an idle thread the card closes first and the text is then sent as a new message. The card's action SHALL NOT run. After the card closes, the message box SHALL be empty.

#### Scenario: Text alone

- **WHEN** a thread's scripted model calls `ask_user` with the options "Postgres" and "SQLite", and the user types "neither, use files" in the message box with no option ticked and clicks the send button
- **AND** the model then calls the project tool `approve_design`, and the user types "not like this" in the message box with no option ticked and clicks the send button
- **THEN** after each send the card closes and the message box is empty; the `ask_user` result says the question was closed without an answer, and the same model request holds the user message "neither, use files"
- **AND** the tool's log holds exactly one entry, not approved, and the next model request holds the user message "not like this"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-toggle.spec.ts -g "text alone closes the card unanswered and reaches the thread as a reply"`

#### Scenario: Text alone in an idle thread

- **WHEN** the user sends "start idle ask", the scripted model ends its turn, and then a project extension opens the choice "Which database?" with the options "Postgres" and "SQLite" without waiting, and logs what it returned
- **AND** the user types "neither, ask me later" in the message box with no option ticked and presses Enter
- **THEN** the card closes and the message box is empty, the extension's log holds exactly one entry with no choice, and the next model request ends with the user message "neither, ask me later"
- **AND** the extension logged that the card closed before the model request that holds "neither, ask me later" was made
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-toggle.spec.ts -g "in an idle thread text alone closes the card unanswered and is sent as a new message"`

## REMOVED Requirements

### Requirement: A card has a text field and a Send button

**Reason**: The card no longer has its own text field and Send button. The message box's text field and send button answer the card.

**Migration**: Type in the message box and use its send button or Enter. The keyboard scenario moves to "A card and the message box share one border and one input".
