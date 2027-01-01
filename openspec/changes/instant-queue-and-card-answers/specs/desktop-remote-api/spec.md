## MODIFIED Requirements

### Requirement: The phone answers a card through the window's path

An `answer` (an option index, a text, or both) and a `dismiss` SHALL go to the card's thread through the same functions as the window's card answer and its Dismiss or Cancel. Unlike send, steer and queue, answer text may start with `/` or `!`. An invalid answer SHALL get `ok` false and change nothing. An answer or dismiss SHALL get `ok` true only when the card is closed after it and the thread has taken the answer's text.

#### Scenario: A card answer from the phone takes the window's path

- **WHEN** two fake conversation hosts that record every driver call each hold an idle thread with the open choice "Which database?" (options "Postgres" and "SQLite", taking no note) and a running thread with the open confirmation "Approve design: Kept", and on the first host the phone command handler gets, for fresh cards each time: `answer` option 1; `answer` option 1 with text "keep it small"; `answer` with text "neither" alone; `dismiss`; on the confirmation `answer` option 0 with text "/rename it"; and `dismiss` on the confirmation
- **AND** on the second host the window's `answerQuestionCard` gets the option "SQLite"; "SQLite" with "keep it small"; "neither" alone; the window's Dismiss (`closeQuestionCard`) gets `cancelled`; `answerQuestionCard` gets "Confirm" with "/rename it"; and the window's Cancel (`closeQuestionCard`) gets `confirmed` false
- **AND** then the phone handler gets `answer` with no option and the text `"   "`, option 2, option -1, option 1.5, option "1", a number as text, an empty card id, a card of an unknown thread, a card of an archived thread, and a card that is already closed
- **THEN** each of the first six gets `ok` true, and the two hosts record the same driver calls in the same order
- **AND** each command of the last list gets `ok` false with a non-empty error, the closed card's error is "This card is already closed.", and the first host records no further driver call

## ADDED Requirements

### Requirement: A card answer is confirmed when the thread has taken it

The desktop SHALL answer a phone's card answer as soon as the card is closed and the thread has taken its text, not when the turn ends. When the card closed but the thread refused the text, the answer SHALL get `ok` false with the reason. The phone SHALL get the changed cards, queue or transcript before the result of a card answer or a queue action.

#### Scenario: A typed card answer is confirmed when the thread takes its text

- **WHEN** the phone answers a card of an idle thread with text, and the turn that the text starts does not end
- **THEN** the answer gets `ok` true, and a card that the same turn shows next can be answered from the phone
- **WHEN** the thread refuses the text after the card closed
- **THEN** the answer gets `ok` false with the thread's reason

### Requirement: A repeated card answer acts once

An `answer` with the command id of an earlier one SHALL act once and get the same result, also when the app restarted after the thread took its text. When the earlier one left the card open, it SHALL be tried again.

#### Scenario: A repeated card answer acts once

- **WHEN** the phone sends the same answer, with the same command id, again while the first one runs and again after it ended
- **THEN** every command gets `ok` true, and the thread got one answer and its text once
- **WHEN** another command id answers the same card
- **THEN** it gets `ok` false and names the winner
- **WHEN** an answer failed and left the card open, and the phone sends it again with the same command id
- **THEN** it is tried again
- **WHEN** the desktop app restarted after the thread took an answer's text, and the phone sends that answer again
- **THEN** it gets `ok` true, and the thread gets nothing
