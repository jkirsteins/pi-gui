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

The system SHALL, when the user sends a message in a running thread that has an open question, close the question unanswered and deliver the message to the running turn at once instead of queueing it for after the turn.

#### Scenario: Reply instead of clicking

- **WHEN** a choice is open in a running thread and the user types a reply and sends it
- **THEN** the card closes, no question is left open, and the reply is shown in the thread and not as a queued message
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts`

### Requirement: An agent can ask the user to choose

The system SHALL offer agents an `ask_user` tool that takes a question and 2 to 4 distinct options, shows them to the user, and reports the user's choice, or that the question was closed without one.

#### Scenario: Bad question

- **WHEN** the question is empty, or there are fewer than 2 or more than 4 options, or an option is empty or repeated
- **THEN** the tool refuses and says what to fix
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a question needs text and two to four distinct options"`

#### Scenario: Option picked

- **WHEN** the user picks an option
- **THEN** the agent is told the question and the option the user chose
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a chosen option is reported back in the user's name"`

#### Scenario: Question closed

- **WHEN** the user closes the question or types a reply instead
- **THEN** the agent is told to act on a reply if one follows, otherwise to end its turn, and not to ask again
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a closed question tells the agent to act on the user's own reply or wait"`
