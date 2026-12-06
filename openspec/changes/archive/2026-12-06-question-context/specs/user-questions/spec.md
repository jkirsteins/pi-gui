## MODIFIED Requirements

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

## ADDED Requirements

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
