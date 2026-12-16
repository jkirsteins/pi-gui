## MODIFIED Requirements

### Requirement: A question is a card, not a modal

The system SHALL draw a confirmation or a choice requested for a thread as a card above the thread's message box, without covering the thread or taking the keyboard, and SHALL keep drawing text prompts (input and editor) as modals. The card SHALL hold only the answer controls (first line, subtask label, options, text field, Send, Dismiss or Cancel, reply hint, feedback) and "Show in transcript", which scrolls the transcript to the question's record. The record SHALL hold the rest.

#### Scenario: Confirmation with a long message

- **WHEN** a thread is asked to confirm "Approve design: Default to worktree" with a markdown message that has the heading "What changes" and the list item "Scenario: default is worktree"
- **THEN** a card in the composer footer shows the title and none of the message's text, and the transcript has one question record with the title whose body shows the heading "What changes" and the list item rendered
- **AND** no modal or backdrop is shown, the message box still takes typing, and confirming closes the card and keeps the typed draft
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "a question is a card above the composer and leaves the thread usable"`

#### Scenario: Confirmation without a message

- **WHEN** a thread is asked to confirm something with a title only, first idle and then running
- **THEN** the card shows the title, and offers "or type a reply below" only while the thread is running
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "a confirmation without a message still draws, and the reply hint shows only while running"`

#### Scenario: Text prompt

- **WHEN** a thread is asked for a line of text
- **THEN** it is shown as a modal dialog and no question card is shown
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "a text prompt is still a modal"`

#### Scenario: Which prompts are questions

- **WHEN** a thread has confirm, select, input and editor prompts open
- **THEN** confirm and select are questions, the oldest question is the card and the oldest text prompt is the modal
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/question-dialogs.spec.ts`

### Requirement: Long questions and prompts keep their buttons on screen

The system SHALL keep the answer controls of a question card (its text field, Send, and Dismiss or Cancel) and the buttons of a text prompt inside the window however long the question's message, title, tabs or list of options are. A question card SHALL stay small because it holds none of the question's context, message or tabs. It SHALL scroll a long list of options inside the card, and SHALL leave the message box on screen. A text prompt SHALL scroll its long part inside the dialog.

#### Scenario: Confirmation with a very long message

- **WHEN** in a 1000x600 window a thread is asked to confirm "Approve the long plan" with a message of 150 lines, "Line 1 of the plan" to "Line 150 of the plan"
- **THEN** the "Confirm" option, the card's text field, Send, Cancel, "Show in transcript" and the message box are fully inside the window, and the card is at most 240 pixels tall and shows no line of the message
- **AND** after the transcript is scrolled to its end with the mouse wheel, "Line 150 of the plan" in the question's record is in view and the card's controls are still fully inside the window
- **AND** after a click on "Show in transcript", the record's heading "Approve the long plan" is in view, and ticking "Confirm" and clicking Send answers the question
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/long-dialogs.spec.ts -g "a very long confirmation keeps its buttons and the message box on screen"`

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

The system SHALL draw a confirmation that comes with tabs in the question's record in the transcript, with a tab strip in place of its message, the first tab selected, and each tab's markdown shown only while its tab is selected. The card SHALL show no tab strip. The "Confirm" option with Send, and Cancel, on the card SHALL answer the question whichever tab is selected.

#### Scenario: Switching tabs

- **WHEN** a thread is asked to confirm something with the message "The fallback summary" and the tabs "Proposal", "Specs (2 scenarios)" and "Design"
- **THEN** the question's record in the transcript shows the three tabs with "Proposal" selected and its text shown, the card shows no tab, and neither the record nor the card shows "The fallback summary"
- **AND** clicking "Design" in the record shows the design text and hides the proposal text, pressing the left arrow key on the focused tab selects "Specs (2 scenarios)", and ticking "Confirm" on the card and clicking Send answers the question
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "a confirmation with tabs opens on the first tab and switches between them"`

#### Scenario: A very long tab keeps the buttons on screen

- **WHEN** in a 1000x600 window with the spec layout "Folded scenarios", a thread is asked to confirm something with tabs "Proposal", "Specs (20 scenarios)" whose outline has 10 requirements with 2 scenarios each, and "Design" with 300 lines, and the user opens the Specs tab in the question's record, clicks "Expand all", and later opens the Design tab
- **THEN** after each of these steps the card's "Confirm" option, Send, Cancel and the message box are fully inside the window and not covered by any other element, without scrolling the page, and the card is at most 240 pixels tall and has no tab strip
- **AND** after "Expand all" the transcript can be scrolled with the mouse wheel until "Scenario 10.2:" is in view, after the Design tab opens it can be scrolled until "Design line 300" is in view, and ticking "Confirm" and clicking Send answers the question
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/long-dialogs.spec.ts -g "a design approval card keeps Confirm, Send, Cancel and the message box on screen"`

### Requirement: A question card shows formatted markdown

The system SHALL render the markdown of a question's message and tabs in its record as formatted text, never showing markdown syntax as literal characters, and SHALL size its headings to fit the record: no smaller than the record's text and no larger than 18px.

#### Scenario: A spec in a tab

- **WHEN** a confirmation's tab holds markdown with headings of levels 1 to 4, a bulleted list with bold words, and inline code
- **THEN** the tab in the question's record shows them as headings, a list, bold text and code, the visible text contains no "#", "**" or backtick characters, and every heading's font size is at least the record text's size and at most 18px
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "tab markdown is formatted, with headings sized for the record"`

### Requirement: A question shows its context

The system SHALL show the first line of a question's title as the heading of its card and of its record in the transcript. The system SHALL show the rest of the title as rendered markdown in the record, under the heading, with no length limit, and SHALL NOT show it on the card. An OS notification for a question SHALL show only the first line.

#### Scenario: Choice with a long markdown context

- **WHEN** a thread is asked to choose, with a title whose first line is the question and whose other lines are markdown with a heading, a table and 40 list items
- **THEN** the card's heading is only the question, and the card shows the options and none of the context
- **AND** the question's record in the transcript has the question as its heading, and shows the context's heading, table and 40 list items rendered
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "a question's context under its first line renders as markdown in its record"`

#### Scenario: Splitting a title

- **WHEN** a question's title is one line, or one line followed by more lines
- **THEN** the first line is the heading, and the other lines, trimmed, are the context, which is empty for a one-line title
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/question-dialogs.spec.ts -g "a question's first line is its heading and the lines after it are its context"`

#### Scenario: Notification for a question with context

- **WHEN** a thread that the user is not viewing asks a question with a context
- **THEN** a notification is logged whose text has the question and none of the context
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/notifications.spec.ts -g "a question's notification shows only the question"`

### Requirement: An outlined tab can show two panes

While the spec layout is "Two panes", the system SHALL show an outlined tab as a list box "Requirements" of all items, grouped by group title with badges and detail counts, beside the selected item's group title and text, its title, badge, text and details. The list's first entry SHALL be selected when the tab opens, even a group without items. A click, or the arrow keys, Home and End, SHALL select an entry. A tab body below 640 pixels wide SHALL show the folded layout.

#### Scenario: The list selects the requirement shown beside it

- **WHEN** the spec layout is "Two panes", a confirmation is asked with a Specs tab whose outline has two groups and three items, and the user opens the Specs tab in a window 1480 pixels wide
- **THEN** the list box "Requirements" shows the three item titles with their detail counts under the two group titles, the first item is selected and its group title, text and detail titles and texts are shown beside the list, clicking the third item shows the third item's text instead of the first's, and pressing the up arrow key selects and focuses the second item and shows its text
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-spec-layout.spec.ts -g "two panes list the requirements and show the selected one beside the list"`

#### Scenario: A narrow card falls back to folded scenarios

- **WHEN** the spec layout is "Two panes", the window is 640 pixels wide, and the user opens an outlined Specs tab in a question's record
- **THEN** no "Requirements" list box is shown, the fold buttons are shown, and no detail text is shown
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-spec-layout.spec.ts -g "a narrow transcript shows folded scenarios even with two panes chosen"`

#### Scenario: A Changes tab opens on its reason and shows its rows

- **WHEN** the spec layout is "Two panes" and a confirmation is asked in a window 1480 pixels wide with one tab "Changes" whose outline's first group is "Why it changes" with the text "Review found a missing case" and no items, followed by a group "greeting" with one item "Hello" whose `change` goes from "It says hello." to "It says hi."
- **THEN** the first entry of the list, "Why it changes", is selected and the text "Review found a missing case" is shown beside the list without a click
- **AND** after a click on "Hello", the region beside the list shows one changed row, in which "hello." is inside a `del` element and "hi." inside an `ins` element
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-spec-layout.spec.ts -g "two panes open a Changes tab on its reason and show its rows"`

### Requirement: A question is recorded in the thread

The system SHALL write every confirmation and choice a thread asks into that thread's session, at the point where it was asked, with its title, its options or its message, and a confirmation's tabs. When the question closes, the system SHALL add how it ended to the same record. The record SHALL stay where it was asked, SHALL be the same after the session is reopened, and SHALL NOT be part of the model's context.

#### Scenario: Recorded where it was asked and kept on reopen

- **WHEN** after a first user message, an extension asks to choose with a title whose later lines are a context, the user picks the second option, the extension asks to confirm with a message and two tabs, the user confirms, and then a second user message is sent
- **THEN** the transcript has one question record for each question, between the two user messages and in the order asked; the choice record holds the title, the options and the outcome (the second option); the confirmation record holds the title, the message, tabs equal to the two tabs asked, and the outcome "Confirm"; after the session is closed and opened again the transcript has the same items in the same order, tabs included; and the model's context holds no text of either question
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test --test-name-pattern "a question is recorded where it was asked and kept on reopen" packages/pi-sdk-driver/test/question-records.test.mts'`

### Requirement: A record is drawn collapsed and read-only

While a question is open, the system SHALL draw its record where it was asked, open: the first line, "Waiting for your answer", and the question's content (the rest of the title and the message as markdown, or the tabs). The open record SHALL have no toggle and no option list. Once the question closes, the record SHALL collapse to the first line and the outcome. Expanded, it SHALL show the content as asked and every option, with the chosen one marked. A record SHALL have no control that answers.

#### Scenario: Collapsed, expanded and after relaunch

- **WHEN** a thread asks to choose between "Red" and "Blue" with a markdown context and the user picks "Blue", then asks to confirm with a markdown message and the two tabs "Proposal" and "Design" and the user clicks Cancel, then asks the same choice again and the user clicks Dismiss, and then the app is relaunched
- **THEN** while each card is open, the newest record shows the question's first line, "Waiting for your answer", and the context, or for the confirmation the two tabs with "Proposal" selected and its text, and that record has no toggle and no option list
- **AND** after each answer the record's heading is exactly the question's first line and its outcome is exactly "Blue", then "Cancel", then "Not answered", with no body shown
- **AND** expanding the first record shows the context's heading and bold text formatted and both options with only "Blue" marked as chosen; expanding the confirmation record shows the tabs "Proposal" and "Design" with "Proposal" selected and its text, a click on "Design" shows the design text, and "Confirm" and "Cancel" are listed with only "Cancel" marked as chosen
- **AND** no record has a button named after an option, "Confirm", "Cancel" or "Dismiss"
- **AND** after the relaunch the three records show again, collapsed, with the same outcomes, and the expanded confirmation record shows both tabs
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-records.spec.ts -g "an answered question is kept in the thread, collapsed, and survives relaunch"`

## ADDED Requirements

### Requirement: A question can be recorded in another thread

The driver SHALL let pi-gui write a question's record into a thread that did not ask it: first the question with an optional subtask ID and title, then its outcome. The record SHALL be projected and kept on reopen like any other record, with its subtask. Writing it SHALL NOT mark the question open for that thread in the catalog, so the thread is never told to ask it again after a restart.

#### Scenario: A record written for another thread

- **WHEN** after a first user message in a thread, pi-gui writes into it a record for request "q1" with the confirmation "Approve design: A", the message "Design A is ready.", two tabs and the subtask "TASK-1.2" "Second", then the outcome "Confirm" for "q1", and then the session is closed and opened again
- **THEN** while the session is open and after it is opened again, the transcript holds exactly one question record, for "q1", with the title, the message, tabs equal to the two tabs, the subtask "TASK-1.2" "Second" and the outcome "Confirm"
- **AND** the catalog never marks "q1" open for the thread, and the model's context holds no text of the question
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test --test-name-pattern "a question recorded for another thread is kept on reopen and marks nothing open" packages/pi-sdk-driver/test/question-records.test.mts'`
