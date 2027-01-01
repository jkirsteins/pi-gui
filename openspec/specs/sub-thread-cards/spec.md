# sub-thread-cards Specification

## Purpose

Says where the questions of a thread that the user does not chat with go. A **sub-thread** is a thread under a task lead, at any depth, that is not a subtask lead. Its **entry point** is the workflow thread in an epic, else the task lead. A **card** is an open question of a thread: a choice, a confirmation or a text prompt.

## Requirements

### Requirement: A sub-thread's choice or confirmation goes to its entry point's agent

pi-gui SHALL send every open choice and confirmation of a sub-thread to its entry point's agent as one message, once. The message SHALL hold the card, the sub-thread's label, the subtask in an epic and a question id. The entry point SHALL show no copy of the card.

#### Scenario: A worker or helper of a task asks a choice

- **WHEN** a worker, or a helper under it, opens a choice or confirmation
- **THEN** the task lead's agent gets one message with the card, the sender and a question id, and the lead shows no card

#### Scenario: A thread of an epic subtask asks

- **WHEN** a worker or helper under a subtask lead opens such a card
- **THEN** the workflow thread's agent gets it, with the subtask and the sender

### Requirement: A sub-thread's text prompt stays with the user

A text prompt of a sub-thread SHALL show in its entry point, with the sub-thread's label and, in an epic, the subtask, because an agent cannot answer it. It SHALL show after the entry point's own cards and SHALL stay the sub-thread's card.

#### Scenario: A worker asks for text

- **WHEN** a sub-thread opens a text prompt
- **THEN** the entry point shows it with the label, its sidebar row shows waiting, and its agent gets no message

### Requirement: A sub-thread keeps its own cards

A sub-thread SHALL keep showing its own cards, with no sender label. A thread outside a task or workflow SHALL keep its cards in place.

#### Scenario: A sub-thread is open

- **WHEN** the user opens a sub-thread with an open card
- **THEN** the card shows there

#### Scenario: A child of a plain thread asks

- **WHEN** a child thread outside a task or workflow opens a card
- **THEN** the card shows in the child only and no agent gets it

### Requirement: The entry point decides who decides

A sub-thread card SHALL have the decision type that `lead-decisions` gives every card: its own type, else `question`. The type SHALL be read at the entry point only. The message to the entry point's agent SHALL say who decides.

#### Scenario: The type is "Lead decides" at the entry point

- **WHEN** the card's type is "lead" there
- **THEN** the message says the agent decides and answers with `answer_subtask_question`, `decided_by` `workflow`, a reason, a cost and an impact, and uses `put_subtask_question_to_user` with `ask_reason` only when the answer is the user's own to give

#### Scenario: The type is "Ask me" at the entry point

- **WHEN** the card's type is "ask" there
- **THEN** the message says the user decides, the agent does not, and it puts the card to the user with `put_subtask_question_to_user` without copying the card

### Requirement: The agent answers a sub-thread card

Only the entry point SHALL answer a card with `answer_subtask_question`. A self-made answer SHALL need a reason, a cost and an impact, and SHALL post a decision entry of the card's type in the entry point and in the sub-thread. The entry SHALL say who decided, the workflow lead or the task lead. The one in the entry point SHALL also name the sub-thread and, in an epic, the subtask.

#### Scenario: The agent decides

- **WHEN** the entry point answers a card of type "lead" with a reason, a cost and an impact
- **THEN** the sub-thread's card gets that answer and both threads record who decided, why, the cost and the impact

### Requirement: Wrong answers are refused

pi-gui SHALL refuse an answer from a thread that is not the entry point, a self-made answer to a card of type "ask" with an error that says the type is set to Ask me and to put the card to the user with `put_subtask_question_to_user` first, and an answer passed on as the user's before the agent put the card to the user. A refused answer SHALL answer no card.

#### Scenario: Another thread answers

- **WHEN** a thread that is not the card's entry point answers it, or answers a text prompt
- **THEN** it is refused

#### Scenario: A field is missing

- **WHEN** a self-made answer has an empty reason, cost or impact
- **THEN** it is refused

#### Scenario: The user decides this type

- **WHEN** the agent answers an "ask" card by its own decision, or passes an answer on before putting it to the user
- **THEN** it is refused

### Requirement: A card takes only an answer of its kind

A choice SHALL take the given text. A confirmation SHALL take "Confirm" or "Decline".

#### Scenario: A confirmation is answered

- **WHEN** the entry point answers a confirmation with "Confirm" or "Decline"
- **THEN** the sub-thread's card is confirmed or declined

### Requirement: An answer that cannot be delivered leaves the card open

When the asking thread rejects the answer, the tool SHALL refuse it with that thread's error, and the card SHALL stay open.

#### Scenario: The asking thread's runtime rejects the answer

- **WHEN** the entry point answers and the asking thread rejects it
- **THEN** the result holds the error and the card stays open

### Requirement: One card takes one answer

Of two answers sent to one card at the same time, exactly one SHALL be accepted.

#### Scenario: Two answers at once

- **WHEN** two answers to one card are sent at the same time
- **THEN** the card is answered once and the other answer is refused

### Requirement: The agent puts a card to the user in its own words

pi-gui SHALL offer the tool `put_subtask_question_to_user` with a question id, question, context, 2 to 4 options that each have a label and an answer, and an optional `ask_reason`. It SHALL act only on an open choice or confirmation that goes to the caller's agent. A confirmation's answers are "Confirm" or "Decline".

#### Scenario: The call is good

- **WHEN** the agent calls the tool for a card it was sent
- **THEN** a choice card opens in its thread with those options, labels trimmed

#### Scenario: The call cannot show a card

- **WHEN** the question id is blank or the thread cannot show a card
- **THEN** it returns "Nothing was shown"

#### Scenario: The card is not open or not the caller's

- **WHEN** the card cannot be acted on
- **THEN** the tool returns why and opens no card

### Requirement: A bad card is not put to the user

The put tool SHALL show nothing for one option, an option without an answer, labels that differ only in case, an empty context, confirmation answers other than "Confirm" or "Decline", or a card already put to the user and still open. While that card is open, an answer passed on as the user's SHALL be refused too.

#### Scenario: The card is already open

- **WHEN** the agent puts the same card again
- **THEN** it is refused

### Requirement: The put tool does not wait for the user

The tool SHALL return at once while the card stays open, so the caller goes on with other cards and messages.

#### Scenario: The call returns

- **WHEN** the card opens
- **THEN** the result says the card is open, names the subtask in an epic, says not to wait, and says that pi-gui sends the pick on by itself and records it here

### Requirement: The agent's card shows what it is about

The card SHALL hold the caller's question and context, then the thread it is about with that thread's own question, then the answer each option sends. It SHALL carry that card's decision type, and the subtask and the sub-thread's label as labels.

#### Scenario: The user reads the card

- **WHEN** the card for a helper in an epic shows
- **THEN** it names the helper and its subtask, quotes the helper's question and shows each option's answer

### Requirement: The user's pick goes on to the card it is about

When the user picks an option, pi-gui SHALL send that option's answer to the card it is about, once, and record it in both threads as decided by the user.

#### Scenario: The user picks

- **WHEN** the user picks an option on the agent's card
- **THEN** the sub-thread's card closes with that answer and both threads record that the user decided

### Requirement: Each thread keeps the record of its own question

The entry point SHALL hold one question record of the agent's card, open until that card closes, with the sub-thread's label and, in an epic, the subtask. It SHALL hold no record of the sub-thread's question. The sub-thread SHALL hold the record of its own question, with no label.

#### Scenario: The user picks an option

- **WHEN** the user picks an option on the agent's card
- **THEN** the entry point's record shows the label the user picked, and the sub-thread's record shows the answer that was sent

### Requirement: A card sent only to the agent does not mark the entry point as waiting

The entry point's sidebar row SHALL show waiting while the agent's card is open. A sub-thread's choice or confirmation that was only sent to the agent SHALL NOT mark it.

#### Scenario: The user answers on the sub-thread instead

- **WHEN** the user answers the sub-thread's own card while the agent's card about it is open, and nothing else in the entry point or under it waits for the user
- **THEN** the agent's card closes and the entry point's row does not show waiting

### Requirement: An "Ask me" exception needs a reason

When the card's type is "lead" for the caller, the put tool SHALL act only with an `ask_reason`, and the card SHALL start with it, as why the user is asked, with the type that is set to Lead decides.

#### Scenario: The agent asks the user anyway

- **WHEN** a "lead" card is put to the user with a reason
- **THEN** the card shows that reason first

### Requirement: A card that is no longer open closes the agent's card

When the card it is about is no longer open, pi-gui SHALL close the caller's card and tell nobody.

#### Scenario: The user answers on the sub-thread

- **WHEN** the user answers the sub-thread's card in the sub-thread
- **THEN** the agent's card closes as "Not answered"

### Requirement: A reply in text to the agent's card goes to the agent

When the user closes a card an entry point's agent wrote without a pick, pi-gui SHALL tell that agent with one message that names the question id and says what it can do next. A typed reply SHALL show as the user's message there, and the card's record SHALL read "Answered in text".

#### Scenario: The user answers in text

- **WHEN** the user sends text instead of picking
- **THEN** the agent gets the text and the one message about the card

#### Scenario: The agent passes the decision on

- **WHEN** the agent then answers the card with `decided_by` user
- **THEN** the sub-thread's card gets the user's decision

### Requirement: A sub-thread card open at a restart reaches the entry point again

When pi-gui stops while a sub-thread's choice or confirmation is open and its entry point shows its own card about it, both cards SHALL show again after the next start, with no run. The pick on the entry point's card SHALL then go on, and its agent SHALL get no message for it.

#### Scenario: The app restarts with both cards open

- **WHEN** the app restarts and the user picks on the entry point's card
- **THEN** one record of it exists, the sub-thread's card gets the answer and no new run or message starts for the card

### Requirement: A card with no agent card is sent again after a restart

A sub-thread card shown again whose entry point shows no card about it SHALL be sent to the entry point's agent, once every card that was open is shown again.

#### Scenario: Only the sub-thread's card was open

- **WHEN** the app restarts
- **THEN** the entry point's agent gets the card's message after the cards are back
