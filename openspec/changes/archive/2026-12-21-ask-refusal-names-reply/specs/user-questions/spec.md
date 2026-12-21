## MODIFIED Requirements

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
