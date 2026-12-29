# user-questions Specification

## Purpose

Defines how a question to the user is shown, kept, marked and answered, and how an agent asks one, so a thread can wait for a decision without blocking the user from reading, switching threads, or answering in their own words.

## Requirements

### Requirement: A question is a card, not a modal

The system SHALL draw a confirmation or a choice requested for a thread as a card at the top of that thread's message box, inside the message box's border, without covering the thread or taking the keyboard, and SHALL keep drawing text prompts (input and editor) as modals. The card SHALL hold only its first line, the subtask label, the options, Dismiss or Cancel, the feedback, and "Show in transcript", which scrolls the transcript to the question's record. The record SHALL hold the rest.

#### Scenario: Confirmation with a long message

- **WHEN** a thread is asked to confirm "Approve design: Default to worktree" with a markdown message that has the heading "What changes" and the list item "Scenario: default is worktree"
- **THEN** a card in the composer footer shows the title and none of the message's text, and the transcript has one question record with the title whose body shows the heading "What changes" and the list item rendered
- **AND** no modal or backdrop is shown, and the message box still takes typing
- **AND** after the user clears the message box, ticking "Confirm" and clicking the send button closes the card
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "a question is a card above the composer and leaves the thread usable"`

#### Scenario: Confirmation without a message

- **WHEN** a thread is asked to confirm something with a title only, first idle and then running
- **THEN** the card shows the title, and it shows the text "or type a reply below" neither while the thread is idle nor while it is running
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "a confirmation without a message still draws, with no reply hint"`

#### Scenario: Text prompt

- **WHEN** a thread is asked for a line of text
- **THEN** it is shown as a modal dialog and no question card is shown
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "a text prompt is still a modal"`

#### Scenario: Which prompts are questions

- **WHEN** a thread has confirm, select, input and editor prompts open
- **THEN** confirm and select are questions, the oldest question is the card and the oldest text prompt is the modal
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/question-dialogs.spec.ts`

### Requirement: A question stays open until it is answered

The system SHALL keep a thread's open questions when the user leaves that thread, and SHALL close only its text prompts.

#### Scenario: Switching threads and coming back

- **WHEN** the user switches to another thread while a choice is open, then comes back and picks an option
- **THEN** the question is still open after the switch, is shown again on return, and closes when the option is picked
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts`

#### Scenario: What is closed on leaving

- **WHEN** a thread with questions and text prompts is left
- **THEN** the questions are kept and the text prompts are cancelled
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/question-dialogs.spec.ts -g "leaving a thread closes its text prompts and keeps its questions"`

### Requirement: A waiting thread is marked in the sidebar

The system SHALL mark a thread that has a question or prompt open as waiting for the user, in place of the running, failed or unseen mark.

#### Scenario: Waiting outranks running

- **WHEN** a running thread has an open question, another thread is only running, and a third has an unseen update
- **THEN** their marks are waiting, running and unseen
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts -g "a thread with an open question is marked as waiting, ahead of running"`

#### Scenario: The mark follows the question

- **WHEN** a question opens in a thread, the user switches away, and later answers it
- **THEN** the thread's row shows the waiting mark while the question is open, other rows do not, and the mark is gone once it is answered
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts`

### Requirement: A typed reply answers a question

The system SHALL, when the user sends a message in a running thread that has an open question, close the question unanswered and deliver the message to the running turn at once instead of queueing it for after the turn, whatever delivery mode the message was sent with. A message sent to the thread by another agent SHALL NOT close a question.

#### Scenario: Reply instead of clicking

- **WHEN** a choice is open in a running thread and the user types a reply and sends it
- **THEN** the card closes, no question is left open, and the reply is shown in the thread and not as a queued message
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts`

#### Scenario: Reply sent as a follow-up

- **WHEN** the user's reply to an open question is sent as a follow-up, as a steer, or with no mode
- **THEN** it is delivered as a steer and the question is closed
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/question-dialogs.spec.ts -g "the user's reply to an open question steers the turn, whatever mode the window asked for"`

#### Scenario: Message from another agent

- **WHEN** another agent sends a message to a thread that has an open question
- **THEN** the message keeps its own delivery mode and the question stays open
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/question-dialogs.spec.ts -g "a message from another agent leaves the question open and keeps its own mode"`

### Requirement: Stopping a run closes its questions

The system SHALL close a thread's open questions unanswered when the user stops that thread's run, so a tool waiting on a question cannot keep the run alive.

#### Scenario: Stop with a question open

- **WHEN** a choice is open in a running thread and the user presses Stop
- **THEN** the card closes and no question is left open
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts`

### Requirement: An agent can ask the user to choose

The system SHALL offer agents an `ask_user` tool that takes a question, a context and 2 to 4 distinct options, shows them to the user, and reports the user's choice, or that the question was closed without one. The context is markdown that lets the user decide without reading the agent's tool calls. The tool SHALL refuse to ask for a worker of a task, which puts its questions to its lead, and for a thread whose brief could not be read.

#### Scenario: Who may ask

- **WHEN** a lead, an ordinary thread, a worker of a task, and a thread with an unreadable brief each want to ask the user
- **THEN** the lead and the ordinary thread may, and the worker and the blocked thread may not
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "only leads and ordinary threads may ask the user"`

#### Scenario: Bad question

- **WHEN** the question or the context is missing or empty, or there are fewer than 2 or more than 4 options, or an option is empty or repeated
- **THEN** the tool refuses and says what to fix
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a question needs text, context and two to four distinct options"`

#### Scenario: Question with context

- **WHEN** an agent asks a question that spans several lines, with a context
- **THEN** the question is shown as one line, and the context is shown under it
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "the question is one line and the context follows it"`

#### Scenario: What the context must say

- **WHEN** an agent reads how to ask the user
- **THEN** it is told to write the context in simplified technical English, to say what it found, to give each option's impact on the user, cost and risk, to compare the options and say why it recommends one, and to explain every task or name the user has not seen
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the ask guidance says what a question's context must explain"`

#### Scenario: Option picked

- **WHEN** the user picks an option
- **THEN** the agent is told the question and the option the user chose
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a chosen option is reported back in the user's name"`

#### Scenario: Question closed

- **WHEN** the user closes the question or types a reply instead
- **THEN** the agent is told to act on a reply if one follows, otherwise to end its turn, and not to ask again
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a closed question tells the agent to act on the user's own reply or wait"`

### Requirement: Long questions and prompts keep their buttons on screen

The system SHALL keep the answer controls of a question card (its options, and Dismiss or Cancel), the message box and its send button, and the buttons of a text prompt inside the window however long the question's message, title, tabs or list of options are. A question card SHALL stay small because it holds none of the question's context, message or tabs, and SHALL scroll a long list of options inside the card. A text prompt SHALL scroll its long part inside the dialog.

#### Scenario: Confirmation with a very long message

- **WHEN** in a 1000x600 window a thread is asked to confirm "Approve the long plan" with a message of 150 lines, "Line 1 of the plan" to "Line 150 of the plan"
- **THEN** the "Confirm" option, Cancel, "Show in transcript", the message box and its send button are fully inside the window, and the card is at most 240 pixels tall and shows no line of the message
- **AND** after the transcript is scrolled to its end with the mouse wheel, "Line 150 of the plan" in the question's record is in view and the send button is still fully inside the window
- **AND** after a click on "Show in transcript", the record's heading "Approve the long plan" is in view, and ticking "Confirm" and clicking the send button answers the question
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/long-dialogs.spec.ts -g "a very long confirmation keeps its buttons and the message box on screen"`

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

### Requirement: Archiving a thread closes its questions

The system SHALL close a thread's open questions unanswered when the user archives that thread, including threads archived along with it, so an archived thread never keeps a pending question.

#### Scenario: Archive with a question open

- **WHEN** a thread has an open choice and the user archives the thread
- **THEN** the thread is archived, no question is left open for it, and when the user unarchives it no question card is shown
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "archiving a thread closes its open questions"`

### Requirement: A confirmation can show tabs

The system SHALL draw a confirmation that comes with tabs in the question's record in the transcript, with a tab strip in place of its message, the first tab selected, and each tab's markdown shown only while its tab is selected. The card SHALL show no tab strip, only the "Confirm" option and Cancel. Ticking "Confirm" and sending from the message box, or Cancel, SHALL answer the question whichever tab is selected.

#### Scenario: Switching tabs

- **WHEN** a thread is asked to confirm something with the message "The fallback summary" and the tabs "Proposal", "Specs (2 scenarios)" and "Design"
- **THEN** the question's record in the transcript shows the three tabs with "Proposal" selected and its text shown, the card shows no tab, and neither the record nor the card shows "The fallback summary"
- **AND** clicking "Design" in the record shows the design text and hides the proposal text, pressing the left arrow key on the focused tab selects "Specs (2 scenarios)", and ticking "Confirm" on the card and clicking the send button answers the question
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "a confirmation with tabs opens on the first tab and switches between them"`

#### Scenario: A very long tab keeps the buttons on screen

- **WHEN** in a 1000x600 window with the spec layout "Folded scenarios", a thread is asked to confirm something with tabs "Proposal", "Specs (20 scenarios)" whose outline has 10 requirements with 2 scenarios each, and "Design" with 300 lines, and the user opens the Specs tab in the question's record, clicks "Expand all", and later opens the Design tab
- **THEN** after each of these steps the card's "Confirm" option, Cancel, the message box and its send button are fully inside the window and not covered by any other element, without scrolling the page, and the card is at most 240 pixels tall and has no tab strip
- **AND** after "Expand all" the transcript can be scrolled with the mouse wheel until "Scenario 10.2:" is in view, after the Design tab opens it can be scrolled until "Design line 300" is in view, and ticking "Confirm" and clicking the send button answers the question
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/long-dialogs.spec.ts -g "a design approval card keeps Confirm, Send, Cancel and the message box on screen"`

### Requirement: A question card shows formatted markdown

The system SHALL render the markdown of a question's message and tabs in its record as formatted text, never showing markdown syntax as literal characters, and SHALL size its headings to fit the record: no smaller than the record's text and no larger than 18px.

#### Scenario: A spec in a tab

- **WHEN** a confirmation's tab holds markdown with headings of levels 1 to 4, a bulleted list with bold words, and inline code
- **THEN** the tab in the question's record shows them as headings, a list, bold text and code, the visible text contains no "#", "**" or backtick characters, and every heading's font size is at least the record text's size and at most 18px
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "tab markdown is formatted, with headings sized for the record"`

### Requirement: An extension can attach tabs to a confirmation

The system SHALL pass the tabs an extension gives in the options of a confirmation to the question, and SHALL drop all of them, keeping the message, when they are not a list of 1 to 8 tabs that each have a non-empty label and markdown text.

#### Scenario: Tabs reach the question

- **WHEN** an extension asks to confirm something with a message and two tabs
- **THEN** the question has the message and both tabs with their labels and markdown, in order
- **Verified by:** `node --test --test-name-pattern "tabs given to confirm reach the question" packages/pi-sdk-driver/test/confirm-tabs.test.mts`

#### Scenario: Malformed tabs are dropped

- **WHEN** an extension asks to confirm something with tabs that are not a list, an empty list, nine tabs, or a tab with an empty label or no markdown
- **THEN** the question has the message and no tabs
- **Verified by:** `node --test --test-name-pattern "malformed tabs are dropped and the message is kept" packages/pi-sdk-driver/test/confirm-tabs.test.mts`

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

### Requirement: An extension can attach an outline to a tab

The system SHALL pass to the question the outline that an extension gives on a confirmation's tab, next to the tab's markdown. An outline names its details in singular and plural and holds groups; a group holds items; an item holds details. Each has a title and a text, and an item may have a badge. When a tab's outline is malformed, the system SHALL drop only that outline and keep the tab.

#### Scenario: Outlines reach the question, and a malformed one is dropped alone

- **WHEN** an extension asks to confirm something with two tabs, the first with a well-formed outline, and then asks again with the outline's group title empty, then with an item without details, then with an outline that is not an object
- **THEN** the first question's tabs equal the given tabs, outline included, and each later question still has both tabs with their labels and markdown, and neither tab has an outline
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/confirm-tabs.test.mts "an outline on a tab reaches the question and a malformed outline is dropped alone"'`

### Requirement: An outlined tab folds its details by default

While the spec layout is "Folded scenarios", the system SHALL show an outlined tab's groups and items with their titles, badges and texts, and SHALL hide each item's details behind a button such as "3 scenarios" that shows and hides them in place. All details SHALL be hidden when the tab opens. One button SHALL show all details ("Expand all") or hide them all ("Collapse all"). Each fold button SHALL report its state to assistive technology and work with Enter and Space.

#### Scenario: Scenarios are folded and open in place

- **WHEN** a confirmation is asked with a Specs tab whose outline has two groups and three items, the first group with the text "Greets people." and the first item with two details, and the user opens the Specs tab
- **THEN** every group title, item title, badge and item text is shown, the text "Greets people." is shown after the first group's title and before its first item's title, and no detail text is shown, the first item's "2 scenarios" button has aria-expanded "false", clicking it shows both of its details and sets aria-expanded "true" while the other items' details stay hidden, pressing Enter on the focused button hides them again, and clicking "Expand all" shows every detail and the button then reads "Collapse all"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-spec-layout.spec.ts -g "an outlined tab folds its scenarios and opens them in place"`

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

### Requirement: The spec layout is an experimental setting

The system SHALL offer in Settings a group "Experimental" with a page "Experimental features". That page SHALL have a row "Spec layout in approval cards" with the choices "Folded scenarios" and "Two panes". "Folded scenarios" SHALL be chosen until the user picks another. The choice SHALL apply to every outlined tab shown after it is made, and SHALL be kept when the app restarts.

#### Scenario: The setting defaults to folded, switches to two panes and survives a restart

- **WHEN** the app starts with a new profile, the user opens Settings, then "Experimental features", picks "Two panes", goes back to the thread, and then the app restarts with the same profile
- **THEN** before the pick "Folded scenarios" is the pressed choice and an outlined Specs tab shows fold buttons and no "Requirements" list box, after the pick an outlined Specs tab shows the "Requirements" list box, and after the restart "Two panes" is still the pressed choice and an outlined Specs tab still shows the list box
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-spec-layout.spec.ts -g "the spec layout setting defaults to folded, switches to two panes and survives a restart"`

### Requirement: A text prompt keeps what the user typed

The system SHALL keep the text the user typed into an open text prompt until the user submits or cancels it, whatever state updates arrive meanwhile, including updates of the same thread's extension status and the answer to another card. Each text prompt SHALL start from its own initial value, also when it is shown right after another one.

#### Scenario: Typed text survives an update of the same thread

- **WHEN** a project extension's command opens two text prompts in a thread, "Which region?" and then "Which zone?", the user types "eu" into "Which region?", and then the thread's extension status "Barrier 1" arrives through the main-process test hook and shows in the thread's extension status line
- **THEN** the "Which region?" text box still holds "eu"
- **AND** after the user clicks Submit, "Which zone?" shows with an empty text box, and after the user types "z1" and clicks Submit, the extension's log shows the answers "eu" and "z1"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "typed text in a text prompt survives an update of the same thread"`

### Requirement: Outline badges can carry a tone

The system SHALL pass to the question an optional `badgeTone` on an outline item, and an optional `badge` and `badgeTone` on an outline detail. The tones are `added`, `removed` and `changed`. The system SHALL drop an unknown tone and keep its item or detail. A detail badge that is not a non-empty text SHALL make the outline malformed, like an item badge does today.

#### Scenario: A tone reaches the question and an unknown tone is dropped alone

- **WHEN** an extension asks to confirm with an outline whose item has the badge "Changed" and the tone "changed", and whose detail has the badge "Added" and the tone "added", and then asks again with the item's tone "purple"
- **THEN** the first question's tabs equal the given tabs, tones and detail badge included
- **AND** the second question's outline still has the item with its badge "Changed" and no `badgeTone` key, and its detail unchanged
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/confirm-tabs.test.mts "a badge tone reaches the question and an unknown tone is dropped alone"'`

### Requirement: Toned badges have their own colors

In both spec layouts, the system SHALL show the badge of an outline detail next to the detail's title, and SHALL color a badge by its tone: green for `added`, red for `removed` and amber for `changed`. A badge without a tone SHALL keep the neutral look.

#### Scenario: Four badges, four colors, in both layouts

- **WHEN** a confirmation is asked with an outlined tab whose items have the badges "Added" (tone `added`), "Changed" (tone `changed`), "Removed" (tone `removed`) and "Modified" (no tone), where the "Changed" item has a detail with the badge "Removed" (tone `removed`), and the user opens the tab with the spec layout "Two panes" in a window 1480 pixels wide, then the window shrinks to 640 pixels so the folded layout shows
- **THEN** in each layout, the four item badges show their texts and have four different text colors
- **AND** in each layout, the detail badge "Removed" is shown next to its detail's title, and has the same text color as the item badge "Removed"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-spec-layout.spec.ts -g "toned badges get their own colors in both layouts"`

### Requirement: A question is recorded in the thread

The system SHALL write every confirmation and choice a thread asks into that thread's session, at the point where it was asked, with its title, its options or its message, and a confirmation's tabs. When the question closes, the system SHALL add how it ended to the same record. The record SHALL stay where it was asked, SHALL be the same after the session is reopened, and SHALL NOT be part of the model's context.

#### Scenario: Recorded where it was asked and kept on reopen

- **WHEN** after a first user message, an extension asks to choose with a title whose later lines are a context, the user picks the second option, the extension asks to confirm with a message and two tabs, the user confirms, and then a second user message is sent
- **THEN** the transcript has one question record for each question, between the two user messages and in the order asked; the choice record holds the title, the options and the outcome (the second option); the confirmation record holds the title, the message, tabs equal to the two tabs asked, and the outcome "Confirm"; after the session is closed and opened again the transcript has the same items in the same order, tabs included; and the model's context holds no text of either question
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test --test-name-pattern "a question is recorded where it was asked and kept on reopen" packages/pi-sdk-driver/test/question-records.test.mts'`

### Requirement: Every question card is recorded and nothing else

The system SHALL record every confirmation and choice that a thread asks through the extension UI, without code in the extension or card that asks it, and SHALL NOT record text prompts or editor prompts.

#### Scenario: Only questions are recorded

- **WHEN** a thread opens a confirmation, a choice, a text prompt and an editor prompt through the extension UI, and each is closed
- **THEN** the confirmation and the choice each have a record, the text prompt and the editor prompt have none, and the recorded requests are exactly the ones the shared question rule accepts
- **Verified by:** `pnpm --filter @pi-gui/session-driver run build && pnpm --filter @pi-gui/pi-sdk-driver run build && node --test --test-name-pattern "only confirmations and choices are recorded" packages/pi-sdk-driver/test/question-records.test.mts`

### Requirement: A record says how its question ended

The system SHALL give each closed question one outcome: the option the user picked, or "not answered". For a confirmation the options are "Confirm" and "Cancel", and the Cancel button counts as picking "Cancel". Every other close is "not answered": Dismiss, a typed reply, Stop, an abort by the extension, a timeout, archiving the thread, and a question still open when its session closes.

#### Scenario: Each way a question ends

- **WHEN** questions are closed by picking an option, by Confirm, by Cancel on a confirmation, by a close without an answer, by the extension aborting its own question, and by a timeout
- **THEN** their outcomes are, in order: that option, "Confirm", "Cancel", and not answered for the last three; and the extension's confirm call returns false for Cancel
- **Verified by:** `pnpm --filter @pi-gui/session-driver run build && pnpm --filter @pi-gui/pi-sdk-driver run build && node --test --test-name-pattern "each way a question ends has its outcome" packages/pi-sdk-driver/test/question-records.test.mts`

#### Scenario: Open when the session closes

- **WHEN** a thread with a saved conversation asks to choose, the user does not answer, the transcript is read, and then the session is closed and opened again
- **THEN** while the session is open the record has no outcome, and after it is opened again the same record reads not answered
- **Verified by:** `pnpm --filter @pi-gui/session-driver run build && pnpm --filter @pi-gui/pi-sdk-driver run build && node --test --test-name-pattern "a question left open when the session closes reads not answered" packages/pi-sdk-driver/test/question-records.test.mts`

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

### Requirement: Only a question cut off by its session closing stays marked open

The system SHALL mark a question as open for its thread in the catalog when its record is written, and SHALL remove the mark when the record gets its outcome, whichever way the question closes: an option, Confirm, Cancel, a close without an answer (Dismiss, a typed reply, Stop or archiving), the extension's abort, or a timeout. A question still open when its session closes SHALL keep its mark, so a graceful quit, a kill and a crash leave the same mark.

#### Scenario: Each close removes the mark and a session close keeps it

- **WHEN** after a first user message a thread asks a choice answered with an option, a confirmation answered with Confirm, a confirmation answered with Cancel, a choice closed without an answer, a choice the extension aborts, and a choice that times out, and then asks the choice "Left open" and its session is closed while it is open
- **THEN** while each question is open the catalog marks its request id as open for the thread, after it closes the mark is gone, and after the session is closed the catalog marks exactly the request id of "Left open"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test --test-name-pattern "only a question left open when its session closes stays marked" packages/pi-sdk-driver/test/question-records.test.mts'`

### Requirement: A helper does not ask the user

A helper thread in a task SHALL NOT ask the user. The `ask_user` tool SHALL refuse for it, as it does for a worker.

#### Scenario: A helper may not ask

- **WHEN** it is decided whether a helper thread in an active task may ask the user
- **THEN** the answer is no
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a helper thread may not ask the user"`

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

### Requirement: An extension can take the typed text with the answer

An extension SHALL be able to pass a function `onNote` in the options of `ctx.ui.select`. The question SHALL then be marked `takesNote` for the app. When the user sends a ticked option with text on that card, the system SHALL call `onNote` with the text before `select` returns the option, and SHALL NOT also deliver the text as a message. A select without `onNote` and a confirmation SHALL NOT be marked.

#### Scenario: The note reaches the extension before the answer

- **WHEN** an extension asks a choice with the options "A" and "B" and an `onNote` function that records its argument and whether `select` has returned, and the host answers with "B" and the note "why"; then the extension asks the same choice without `onNote`, and a confirmation
- **THEN** the first question is marked `takesNote`, `onNote` was called once with "why" before `select` returned "B"; the second question and the confirmation are not marked
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/question-notes.test.mts "a note reaches the extension before the answer"'`

### Requirement: An outline entry can carry a text change

The system SHALL pass to the question an optional `change` on an outline group, item or detail. A `change` holds the old text as `before`, the new text as `after`, and an optional `note`. `before` and `after` SHALL be texts, and `note`, when given, a non-empty text. The system SHALL drop a malformed `change` alone and keep its group, item or detail.

#### Scenario: A change reaches the question and a malformed one is dropped alone

- **WHEN** an extension asks to confirm with an outline whose group, item and detail each carry a `change`, the group's with an empty `before`, the item's with the note "Moved from ADDED to MODIFIED.", and then asks again with the detail's `before` set to the number 3 and the item's `note` set to an empty text
- **THEN** the first question's tabs equal the given tabs, every `change` included
- **AND** in the second question the group keeps its `change`, the item and the detail have no `change` key, and every other field of them is unchanged
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/confirm-tabs.test.mts "a text change reaches the question and a malformed one is dropped alone"'`

### Requirement: A text change shows as rendered rows with marked words

In both spec layouts, the system SHALL show an entry with a `change` as its note and then rendered rows, one per line, in place of its `markdown`. Rows SHALL show no raw markdown markers and no diff prefix, and SHALL wrap inside the question's record. Removed words SHALL be struck through and added words underlined, both tinted. A wholly removed or added row SHALL be marked as a whole. A tab with a `change` SHALL have a toggle button "Source diff" that shows every entry's `markdown` instead.

#### Scenario: A changed step and an added step

- **WHEN** a confirmation is asked with a tab "Changes" and a tab "Proposal" without an outline, and the "Changes" outline has an item "Cases" and its detail "Edited", each with a `change` and with the matching `diff` block as its `markdown`
- **AND** the item's `change` has the note "Moved from ADDED to MODIFIED." and goes from "The system SHALL handle cases." to "The system SHALL handle all cases."
- **AND** the detail's `change` goes from the steps "- **WHEN** Ann opens the app", "- **THEN** it says hello", "- **AND** the log is empty", "- **Verified by:** \`node --test greeting\`" to the same steps with the THEN step "- **THEN** it says good morning" and the AND step "- **AND** the file \`apps/desktop/src/greeting.ts\` holds the text", and the user opens the detail in the folded layout
- **THEN** the item shows the note "Moved from ADDED to MODIFIED." and then one changed row, in which "all" is inside an `ins` element
- **AND** the detail shows five rows: the WHEN step unchanged, the THEN step changed, the old AND step removed, the new AND step added, and the Verified by step unchanged
- **AND** in the THEN row "hello" is inside a `del` element, "good morning" is inside an `ins` element, and "it says" is in neither
- **AND** the whole text of the removed row is inside a `del` element, the whole text of the added row is inside an `ins` element, and the unchanged rows hold no `del` or `ins` element
- **AND** every `del` element has the computed text decoration line-through and every `ins` element underline, and the computed background color of `del` and of `ins` is not transparent and differs between the two
- **AND** "WHEN", "THEN", "AND" and "Verified by:" are bold, "apps/desktop/src/greeting.ts" and "node --test greeting" are inline code, and the tab's text has no "**", no backtick and no line that starts with "+" or "-"
- **AND** the "Source diff" button has aria-pressed "false"; after a click it has aria-pressed "true", the item shows the line "+The system SHALL handle all cases.", the detail shows the line "+- **AND** the file \`apps/desktop/src/greeting.ts\` holds the text", and the tab shows no rows; after a second click the rows show again
- **AND** on the "Proposal" tab no "Source diff" button is shown
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-change-view.spec.ts -g "a changed step and an added step show as rendered rows with marked words"`

#### Scenario: Long identifiers wrap inside the card

- **WHEN** the window is 640 pixels wide and a confirmation is asked, shown in its record in the transcript, with a "Changes" tab whose changed detail adds the step "- **AND** the approval card lists \`apps/desktop/src/features/extensions/a-file-name-that-is-much-too-long-for-one-line-of-the-card.tsx\` for approval" and the step "- **AND** the key \`<key>\` is kept", where `<key>` is "LongIdentifier" written 16 times with nothing between, and the user opens the detail
- **THEN** the inline code of each of the two added rows covers more than one line
- **AND** neither of the two rows nor the tab panel is wider inside than it is outside, so nothing scrolls sideways
- **AND** each of the two words "approval" in the first added row lies on a single line
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-change-view.spec.ts -g "a long identifier in a changed row wraps inside the card"`

### Requirement: A long text change shows only the rows near its changes

The system SHALL keep the unchanged rows that are at most three rows away from a changed, added or removed row. It SHALL fold every other run of unchanged rows into one row with the text "<n> unchanged lines", or "1 unchanged line", where n counts its source lines. A fenced code block and a table SHALL each be one row, and SHALL change only as a whole removed row and a whole added row.

#### Scenario: A long plan with a changed line, a changed code block and a changed table

- **WHEN** the rows are built from an old text of thirty lines "Run step <n> once." for n from 1 to 30, followed by a fenced `sh` code block with the line "pnpm test", followed by the table lines "| Step | Time |", "| --- | --- |" and "| build | 2 min |", and a new text where lines 15 and 23 end in "twice.", the code block's line is "pnpm test:unit" and the last table line is "| build | 3 min |"
- **THEN** the rows are, in order: a folded row "11 unchanged lines", three unchanged rows (steps 12 to 14), a changed row for step 15, three unchanged rows (steps 16 to 18), a folded row "1 unchanged line", three unchanged rows (steps 20 to 22), a changed row for step 23, three unchanged rows (steps 24 to 26), a folded row "1 unchanged line", three unchanged rows (steps 28 to 30), a removed row with the old code block, a removed row with the old table, an added row with the new code block, and an added row with the new table
- **AND** each table row's block is the table's three lines, unchanged
- **AND** the changed row's parts are "Run step 15" unchanged, "once." removed and "twice." added
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/text-change.spec.ts -g "a long text folds unchanged rows and changes a code block and a table as whole rows"`

### Requirement: An agent answers the user's reply before it asks again

After the user replies to an `ask_user` card, the agent SHALL answer what they said before it puts a new card to them. It answers in plain text and ends its turn, or in the `answer_to_reply` parameter of its next `ask_user` call. Every reply SHALL count the same, however it was sent. The new card SHALL show the answer first. A refusal of an early card SHALL name the reply.

#### Scenario: The guidance says to answer first

- **WHEN** an agent reads how to ask the user
- **THEN** it is told to answer what the user said in a reply first, in plain text or in `answer_to_reply`, before it puts the next decision to them
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the ask guidance says to answer the user's reply before asking again"`

#### Scenario: The text after a reply says to answer first

- **WHEN** the user picks an option, or closes a card without picking one
- **THEN** the text the agent gets back tells it to answer what the user said first, in plain text or in `answer_to_reply`, before it puts the next decision to them
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "the text after a reply tells the agent to answer it before asking again"`

#### Scenario: Every reply requires an answer before the next card

- **WHEN** the user replies to the card "Which way?" in any of these ways: ticks the option "Lazy picker"; ticks "Lazy picker" and adds text; ticks "Lazy picker" and then sends a message that waits until the run ends; types text on the card with no option; or types a message after the card closed, in the same run or in a later one. Then the agent calls `ask_user` in the run that received the reply without `answer_to_reply`, or with it blank
- **THEN** in every case the tool shows no card and returns a refusal that tells the agent to answer in `answer_to_reply`, or in plain text and end its turn
- **AND** the refusal does not contain "The user replied to your last question"
- **AND** after a tick with no text, the refusal contains `the user picked "Lazy picker"`, the question "Which way?", "That pick is the whole reply." and "Nothing is missing."
- **AND** after a tick with text, or a tick and then a message, the refusal contains `the user picked "Lazy picker"`, the question "Which way?", "also typed a message", "Nothing is missing." and "If the message is not in the thread yet, it reaches you when you end your turn."
- **AND** after text with no tick, the refusal contains the question "Which way?", "got a reply: the user's message.", "Nothing is missing." and "If it is not in the thread yet, it reaches you when you end your turn.", and it does not contain "picked"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-answer-first.test.ts "every kind of reply to a card requires an answer before the next card"`

#### Scenario: The refusal names the reply that armed it

- **WHEN** the agent has two cards open at once, "First?" and "Second?", the user ticks "Lazy picker" on "First?" and then dismisses "Second?" with no text, and the agent calls `ask_user` again without `answer_to_reply`
- **THEN** the tool shows no card, and the refusal contains `On your question "First?" the user picked "Lazy picker"` and "That pick is the whole reply.", and it does not contain "Second?"
- **AND** when the run then ends and the user types a message that starts a new run, the next `ask_user` call without `answer_to_reply` shows no card, and its refusal contains `Your question "Second?" got a reply: the user's message.`, and it does not contain "First?" or "picked"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-answer-first.test.ts "the refusal names the pick when a second open card is dismissed"`

#### Scenario: The answer is shown first on the next card

- **WHEN** the user replied to a card, and the agent calls `ask_user` with `answer_to_reply`
- **THEN** the card shows the question, then the answer under the heading "Answer to your reply", then the context
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-answer-first.test.ts "the answer to the reply is shown first on the next card"`

#### Scenario: When a reply counts as answered

- **WHEN** a card with `answer_to_reply` was shown and the user dismissed it with no text; or the agent answered in plain text, the run ended, and the user's next message started a new run
- **THEN** the next `ask_user` call without `answer_to_reply` shows its card
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-answer-first.test.ts "a reply counts as answered after a card with the answer or at the end of its run"`

#### Scenario: What is not a reply

- **WHEN** the user dismisses a card with no text and no message follows in the run; or the next run is started by another thread's message; or an extension sends a message after a closed card; or the epic workflow answers or closes a workflow lead's card
- **THEN** the next `ask_user` call without `answer_to_reply` shows its card
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-answer-first.test.ts "a dismissed card, a thread message, an extension message and a workflow answer are not replies"`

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

### Requirement: A question can be recorded in another thread

The driver SHALL let pi-gui write a question's record into a thread that did not ask it: first the question with an optional subtask ID and title, then its outcome. The record SHALL be projected and kept on reopen like any other record, with its subtask. Writing it SHALL NOT mark the question open for that thread in the catalog, so the thread is never told to ask it again after a restart.

#### Scenario: A record written for another thread

- **WHEN** after a first user message in a thread, pi-gui writes into it a record for request "q1" with the confirmation "Approve design: A", the message "Design A is ready.", two tabs and the subtask "TASK-1.2" "Second", then the outcome "Confirm" for "q1", and then the session is closed and opened again
- **THEN** while the session is open and after it is opened again, the transcript holds exactly one question record, for "q1", with the title, the message, tabs equal to the two tabs, the subtask "TASK-1.2" "Second" and the outcome "Confirm"
- **AND** the catalog never marks "q1" open for the thread, and the model's context holds no text of the question
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test --test-name-pattern "a question recorded for another thread is kept on reopen and marks nothing open" packages/pi-sdk-driver/test/question-records.test.mts'`

### Requirement: The first answer to a card wins

Main SHALL let only the first answer to an open question card act, from a window (Send, a quick answer, Dismiss or Cancel) or from the phone. The first answer SHALL claim the card before anything is delivered. A later answer SHALL change nothing. A window answer that loses SHALL act as an answer to a closed card does today. A phone answer that loses SHALL get `ok` false with a message that names the winner. An answer that leaves the card open SHALL give the claim back.

#### Scenario: The first answer wins and a later one changes nothing

- **WHEN** a fake conversation host that records every driver call holds a running thread with the open choice "Which database?" with the options "Postgres" and "SQLite", the phone answers "Postgres" with the text "phone text" and its queue write is held, and while it is held the window sends "SQLite" with the text "desk text", the window clicks Dismiss, and the phone answers option 1; then the write is released
- **THEN** the window's send fails with "This question was closed before your answer reached it. Your message was not sent.", its Dismiss changes nothing, the second phone answer gets `ok` false with "Answered on the phone: Postgres", and the first gets `ok` true
- **AND** the host recorded exactly one queue write, "phone text", and one response, the value "Postgres"
- **WHEN** after that the window sends the option "SQLite" alone and the phone answers option 1
- **THEN** the window's send records no driver call and the phone gets `ok` false with "Answered on the phone: Postgres"
- **WHEN** on a new card of an idle thread the window sends "SQLite" while the runtime's response is held, and the phone answers option 0 and then dismisses
- **THEN** both phone commands get `ok` false with "Answered on the desktop: SQLite", and the host recorded one response, the value "SQLite"
- **WHEN** on a new card of the running thread the window sends the text "neither" alone while its queue write is held, and the phone answers option 0
- **THEN** the phone gets `ok` false with "Closed on the desktop without an answer."
- **WHEN** on a new card the phone answers option 0 with a text whose queue write the driver refuses with "the driver refused it"
- **THEN** the phone gets `ok` false with "the driver refused it", the card is still open, and a window send of "SQLite" then answers it
- **WHEN** a card is closed by Stop and the phone then answers it
- **THEN** the phone gets `ok` false with "This card is already closed."
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/card-answer-race.spec.ts -g "the first answer wins and a later one changes nothing"`

### Requirement: A card open when pi-gui stopped is shown again

At launch, the system SHALL show again, with no run and no message, each question marked open in the catalog that no user message follows in its thread. The card SHALL have the request id, content, `askUser` mark and `decisionType` of its record, and be marked `restored`. Other marks SHALL be removed. Its record SHALL read "Waiting for your answer" until it is answered or closed. Its mark SHALL stay until it is closed without an answer or its answer is in the thread.

#### Scenario: Restored from its record, with its mark kept until it closes

- **WHEN** in a thread with a saved conversation an extension asks the choice "Old?" with the options "A" and "B", the thread then gets the user message "go on" and its run ends; the extension then asks the choice "Which database?" with the options "Postgres" and "SQLite", marked `askUser` and with `decisionType` "question", and the confirmation "Approve design: R" with the message "Summary", the tabs "Proposal" and "Design" and `decisionType` "design"; the session is closed with all three open; and a new driver on the same files is asked to restore the three marked questions
- **THEN** the new driver emits exactly two host requests, with the request ids, kinds, titles, options, message, tabs and `decisionType` of "Which database?" and "Approve design: R", the choice marked `askUser` and both marked `restored`; it returns those two request ids; the catalog marks exactly those two; and the transcript shows both records with no outcome and the record of "Old?" as not answered
- **AND** after that session is closed and a third driver restores the two marks, it emits the same two host requests again
- **AND** after the host closes "Which database?" without an answer and answers "Approve design: R" with Confirm, the model receives exactly one request, whose last message contains "Approve design: R" and "Confirm"; after that run ends, the catalog marks nothing, and the transcript shows "Which database?" as not answered and "Approve design: R" as "Confirm"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test --test-name-pattern "a card shown again comes from its record and keeps its mark until it closes" packages/pi-sdk-driver/test/restored-questions.test.mts'`

### Requirement: The answer to a card shown again goes to its thread

An answer to a card shown again (an option, Confirm or Cancel) SHALL reach its thread as one thread message from pi-gui that names the card and the answer, and tells the agent to call again any tool other than `ask_user` that asked it. A close without an answer SHALL send nothing.

#### Scenario: Killed with a card open, launched twice, then answered

- **WHEN** thread "Approve" runs the project tool `approve_design`, which asks the confirmation "Approve design: Kept" with the tabs "Proposal" and "Design" and logs what it returned; thread "Other" has one finished exchange; and the app's process group is killed with SIGKILL and the app is launched again with the same data, with no user input
- **THEN** with "Approve" selected, the card "Approve design: Kept" is shown, its sidebar row has `data-sidebar-indicator="waiting"`, its transcript has exactly one question record for it, showing "Waiting for your answer", and no `thread-message-row` element
- **AND** after the user sends "say barrier" in "Other" and its reply "said: barrier" shows, the scripted model has received no request for "Approve" since the kill
- **AND** when the app is then asked to quit, it shows no quit prompt and exits with code 0; after it is launched again with the same data, "Approve" shows exactly one card "Approve design: Kept" and exactly one question record for it, and after a second "say barrier" in "Other" is answered, the model has still received no request for "Approve" since the kill
- **AND** after the test runs `send_message_to_thread` from "Other" to "Approve" with "Held note 5N", whose tool result's status is "queued", and the user ticks "Confirm" on the card and clicks the send button, the next request for "Approve" ends with a message that contains "Approve design: Kept" and "Confirm", and the transcript shows a `thread-message-row` element whose `message-project-origin` element reads "From the app"
- **AND** the model calls `approve_design` again, no card "Approve design: Kept" is shown, the tool's log holds exactly one entry, approved, and the next request holds the tool result "approved"
- **AND** "Held note 5N" is in the requests for "Approve" after the message from the app, exactly once
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/restored-cards.spec.ts -g "a card open at a kill comes back on each launch with no run, and its answer reaches the thread"`

### Requirement: Only the user's own message passes a card shown again

While a card shown again is open, messages for its thread that are not the user's own SHALL wait in its queue and start no run. The user's own message, from the window or the phone, SHALL be a reply as for a live card: it closes the card without an answer and reaches the thread.

#### Scenario: The user's own phone message closes a card shown again as a reply

- **WHEN** a fake conversation host holds an idle thread with an open choice marked `restored` and a pending question, and the phone sends the message "use files" to that thread
- **THEN** the phone message is taken, the host recorded one queue write that holds "use files" and one response that closes the card without an answer, and no direct send
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/message-ids.spec.ts -g "a phone message to an idle thread with a card shown again closes the card as a reply"`

### Requirement: The answer goes first and is kept until it is in the thread

The answer message SHALL go first in the thread's queue, before every message that waited behind the card. The card's mark SHALL stay until the answer message is in the thread. An answer not yet in the thread at a launch SHALL be queued again, once.

#### Scenario: The answer goes before held messages and is not lost before it reaches the thread

- **WHEN** a driver restores the marked confirmation "Approve design: R", its start gate holds every queued start, the app queues the thread message "Held 2H" for the thread, and the host answers the card with Confirm
- **THEN** the driver's queue holds the answer message first and "Held 2H" second, and the catalog still marks "Approve design: R"
- **AND** after the session is closed with both still queued, a new driver whose gate lets starts through is asked to restore the mark: it emits no host request, returns the id, and its queue holds exactly one answer message for "Approve design: R"
- **AND** after the app queues "Held 2H" again, the model's first request ends with the answer message and holds no "Held 2H", a later request holds "Held 2H" once, and the catalog then marks nothing
- **AND** a third driver asked to restore the same request id emits no host request, queues nothing and returns no id
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test --test-name-pattern "the answer to a card shown again goes first and is queued again until it is in the thread" packages/pi-sdk-driver/test/restored-questions.test.mts'`

### Requirement: The same card asked again takes the answer once

When an extension asks a card with the same kind, title, options, message and tabs as a card shown again that the user answered, and no such card was asked in the thread since that answer, the driver SHALL answer it at once with that answer, record it with that outcome, and not show it or mark it open. Each answer SHALL answer at most one card. A card shown again that was closed without an answer SHALL answer nothing.

#### Scenario: One identical card takes the answer, others are shown

- **WHEN** a driver restores the marked choice "Which database?" with the options "Postgres" and "SQLite" and the marked confirmation "Approve design: R" with the message "Summary" and the tabs "Proposal" and "Design", and the host closes the choice without an answer and answers the confirmation with Confirm
- **AND** the extension then asks "Which database?" again, and "Approve design: R" with the text of the "Design" tab changed, and the host closes both without an answer
- **AND** the extension then asks "Approve design: R" with the first tabs twice
- **THEN** the second "Which database?" and the changed "Approve design: R" each emit a host request
- **AND** the first "Approve design: R" with the first tabs returns true with no host request, is recorded with the outcome "Confirm", and is not marked open; the second emits a host request
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test --test-name-pattern "the same card asked again takes the answer given to the card shown again once" packages/pi-sdk-driver/test/restored-questions.test.mts'`
