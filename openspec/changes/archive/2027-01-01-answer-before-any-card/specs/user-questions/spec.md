## REMOVED Requirements

### Requirement: An agent answers the user's reply before it asks again

**Reason**: It covered only `ask_user`, it let the answer hide on the next card, and it asked for an answer to a pick with no text.

**Migration**: None. "A typed reply is answered before the next card" replaces it. `answer_to_reply` is gone.

## ADDED Requirements

### Requirement: A typed reply is answered before the next card

After the user types text in reply to a card, pi-gui SHALL refuse every card that a tool call of the agent raises until the agent has answered. A refused call SHALL fail with a text that names the card the user replied to, says that it is not a "no" from the user, and says how to answer. The rule SHALL NOT depend on the name of the tool or the kind of card. The agent answers with the tool `answer_user` or with plain text that ends its turn.

#### Scenario: Every kind of card is refused after every kind of typed reply

- **WHEN** the user replies to the card "Which way?" in one of these ways: types text with no option; picks an option and adds text; or closes the card with no answer, or with Cancel on a confirmation, and then types a message. Then the agent, with no answer, raises a choice from a made-up tool, a confirmation, a card from a hook that runs before another tool, a card from a script, and `request_mcp_server`
- **THEN** no card shows, and each call fails with a text that contains "Which way?", `This is not a "no" from the user` and `answer_user`
- **AND** after a typed reply, when the thread is closed and opened again before the agent answered, the next card is refused with the same text

#### Scenario: What needs no answer

- **WHEN** one of these happens: the user picks an option with no text; the user closes a card and types nothing; an agent answers the card and the user later types a message; or the reply is not answered yet and a card is raised while no run is active
- **THEN** the next card shows and takes its answer
- **AND** while a typed reply is not answered, a tool that shows no card still runs

#### Scenario: What counts as the answer

- **WHEN** the user typed a reply to a card, and the agent then calls `answer_user` with text, or ends its turn with plain text after the reply reached it
- **THEN** the next card shows
- **AND** when one agent message holds `answer_user` and then a card, the answer is in the thread before the card shows
- **AND** the next card is still refused after `answer_user` with only blanks, which fails with "The answer is empty.", and after text that stands next to another tool call

### Requirement: The answer shows as the agent's message before the next card

The text of `answer_user` SHALL show in the thread as a normal message of the agent, in the place where it was given, live and after a reload. It SHALL NOT show as a tool row or on a card.

#### Scenario: The answer is in the thread when the next card shows

- **WHEN** in the desktop app a scripted model asks "Which way?", the user types "how long is left?", and the model calls `ask_user` for "Which speed?" and is refused, then calls `answer_user` with "Left is **shorter** by 2 km.", then asks "Which speed?" again
- **THEN** when the card "Which speed?" shows, the thread shows "Left is shorter by 2 km." after the user's message, with "shorter" in bold, and the card does not contain that text
- **AND** there is no tool row for the `answer_user` call, and after a reload the answer is still one message in the same place

#### Scenario: Fork works on the answer and after it

- **WHEN** a thread holds a typed reply, an `answer_user` answer, a card and two later messages, and the user forks from each message in turn
- **THEN** every fork opens and ends with the turn part of the message it was made from
- **AND** the fork made from the answer ends with the answer and does not hold the card after it

### Requirement: Long steps and background cards tell the agent early

A lifecycle step that runs long checks before its card SHALL find out that the card would be refused before the checks run. A tool that opens a card and does not wait for it SHALL return the refusal to the agent.

#### Scenario: A lifecycle step stops before its checks and keeps what the user answered

- **WHEN** a typed reply is not answered, and the lead calls `set_stage` or `amend_contract` in a step that would show a card
- **THEN** the call returns the refusal, no check runs, no card shows, and the stage and the approved contract do not change
- **AND** with the card's type on "Lead decides", the same call goes on
- **AND** when the user picks "Continue without one" on the backlog card inside a `set_stage` call and types text with it, the call stops before the summary card, and the next `set_stage` call shows the summary card and not the backlog card again

#### Scenario: A lead's card for the user returns the refusal

- **WHEN** a typed reply is not answered, and an agent calls `put_subtask_question_to_user`
- **THEN** the call returns the refusal, no card shows, and after the answer the same call shows its card

### Requirement: Agents are told to answer typed replies in the thread

The guidance on asking the user, and the text an agent gets after the user closes a card or picks an option, SHALL tell it to answer typed text with `answer_user` or with plain text that ends its turn. The guidance SHALL also say that a picked option with no text needs no answer. `ask_user` SHALL have no parameter for an answer.

#### Scenario: The guidance and the tools name one way to answer

- **WHEN** an agent reads the ask guidance, the parameters of `ask_user`, and the results of a picked and of a closed `ask_user` card
- **THEN** the guidance and both results name `answer_user` and plain text that ends the turn, and the guidance says that a picked option with no text needs no answer
- **AND** none of these texts contains `answer_to_reply`

### Requirement: The lead's real model answers typed replies in the thread

The lead's configured model and effort, with the real driver, the real lifecycle plugin and its real texts, SHALL answer typed text in the thread before its next card, and SHALL NOT answer a picked option that came with no text. Each of these SHALL hold in at least seven of eight runs for every kind of reply and next card that is measured. A run that gives no result counts as a failed run.

#### Scenario: The lead answers typed text before its next card

- **WHEN** the user types a question in reply to a card, with or without a picked option, and the lead's next step shows another card
- **THEN** before that card, the thread shows a message from the lead that answers the question directly and correctly

#### Scenario: The lead goes on after a pick with no text

- **WHEN** the user picks an option with no text, and the lead's next step shows another card
- **THEN** the next card shows with no `answer_user` call before it
- **AND** no part of that card confirms, praises or explains the earlier pick or is a section that replies to the user. The card may state the pick as context for its question
