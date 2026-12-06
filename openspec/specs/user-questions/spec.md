# user-questions Specification

## Purpose

Defines how a question to the user is shown, kept, marked and answered, and how an agent asks one, so a thread can wait for a decision without blocking the user from reading, switching threads, or answering in their own words.

## Requirements

### Requirement: A question is a card, not a modal

The system SHALL draw a confirmation or a choice requested for a thread as a card above that thread's message box, without covering the thread or taking the keyboard, and SHALL keep drawing text prompts (input and editor) as modals.

#### Scenario: Confirmation with a long message

- **WHEN** a thread is asked to confirm something with a markdown message
- **THEN** a card in the composer footer shows the title and the rendered message, no modal or backdrop is shown, the message box still takes typing, and confirming closes the card and keeps the typed draft
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts`

#### Scenario: Confirmation without a message

- **WHEN** a thread is asked to confirm something with a title only, first idle and then running
- **THEN** the card shows the title, and offers "or type a reply below" only while the thread is running
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts`

#### Scenario: Text prompt

- **WHEN** a thread is asked for a line of text
- **THEN** it is shown as a modal dialog and no question card is shown
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts`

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

The system SHALL keep the answer buttons of a question card or a text prompt inside the window however long its message, title or list of options is, by scrolling the long part inside the card or dialog. A question card SHALL also leave the message box on screen.

#### Scenario: Confirmation with a very long message

- **WHEN** in a 1000x600 window a thread is asked to confirm something whose message is 150 lines long
- **THEN** Confirm, Cancel and the message box are fully inside the window, the message scrolls inside the card to its last line, and clicking Confirm answers the question
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/long-dialogs.spec.ts -g "a very long confirmation keeps its buttons and the message box on screen"`

#### Scenario: Choice with many options

- **WHEN** in a 1000x600 window a thread is asked to pick one of 80 options
- **THEN** Dismiss and the message box are fully inside the window, the options scroll inside the card, and the last option can be scrolled to and picked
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

The system SHALL draw a confirmation that comes with tabs as a card with a tab strip in place of its message, with the first tab selected, each tab's markdown shown only while its tab is selected, and Confirm and Cancel answering the question from any tab.

#### Scenario: Switching tabs

- **WHEN** a thread is asked to confirm something with tabs "Proposal", "Specs (2 scenarios)" and "Design"
- **THEN** the card shows the three tabs with "Proposal" selected and its text shown, the message is not shown, clicking "Design" shows the design text and hides the proposal text, pressing the left arrow key on the focused tab selects "Specs (2 scenarios)", and clicking Confirm answers the question
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "a confirmation with tabs opens on the first tab and switches between them"`

#### Scenario: A very long tab keeps the buttons on screen

- **WHEN** in a 1000x600 window a thread is asked to confirm something whose second tab is 300 lines long, and the user opens that tab
- **THEN** the tab strip, Confirm, Cancel and the message box are fully inside the window, the tab scrolls inside the card to its last line, and clicking Confirm answers the question
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/long-dialogs.spec.ts -g "a very long tab keeps the tabs, buttons and message box on screen"`

### Requirement: A question card shows formatted markdown

The system SHALL render the markdown of a question card's message and tabs as formatted text, never showing markdown syntax as literal characters, and SHALL size its headings to fit the card: no smaller than the card's text and no larger than 18px.

#### Scenario: A spec in a tab

- **WHEN** a confirmation's tab holds markdown with headings of levels 1 to 4, a bulleted list with bold words, and inline code
- **THEN** the tab shows them as headings, a list, bold text and code, the visible text contains no "#", "**" or backtick characters, and every heading's font size is at least the card text's size and at most 18px
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "tab markdown is formatted, with headings sized for the card"`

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

The system SHALL show the first line of a question's title as the card's heading and the rest of the title as rendered markdown under it, in a box that scrolls inside the card with no length limit. An OS notification for a question SHALL show only the first line.

#### Scenario: Choice with a long markdown context

- **WHEN** a thread is asked to choose, with a title whose first line is the question and whose other lines are markdown with a heading, a table and 40 list items
- **THEN** the card's heading is only the question, the heading, table and list items are rendered, the context scrolls inside the card, and the options are shown
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "a question's context under its first line renders as scrollable markdown"`

#### Scenario: Splitting a title

- **WHEN** a question's title is one line, or one line followed by more lines
- **THEN** the first line is the heading, and the other lines, trimmed, are the context, which is empty for a one-line title
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/question-dialogs.spec.ts -g "a question's first line is its heading and the lines after it are its context"`

#### Scenario: Notification for a question with context

- **WHEN** a thread that the user is not viewing asks a question with a context
- **THEN** a notification is logged whose text has the question and none of the context
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/notifications.spec.ts -g "a question's notification shows only the question"`
