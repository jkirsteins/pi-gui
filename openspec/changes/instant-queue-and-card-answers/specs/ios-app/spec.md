## ADDED Requirements

### Requirement: The phone app draws queued messages and pending card answers in the transcript

The iOS app SHALL draw queued messages and card answers on their way as rows at the end of the transcript, with the mark and the actions that the core gives. The "Editing queued message" bar SHALL stay at the message box. With a card shown, a ticked option or a text SHALL turn Send on, also while a message or another answer is pending.

#### Scenario: Queue actions and card answers show at once on the simulator

- **WHEN** the app is paired with the fake desktop, which holds its answer to a queue action or a card answer until the phone's next command, and the user queues a message in a running thread
- **THEN** the message shows in the transcript as "Queued" with Steer, Edit and Delete
- **WHEN** the user taps Delete
- **THEN** the row is gone before the desktop answers
- **WHEN** a card shows, and the user answers it with text
- **THEN** the card is gone and the answer shows as "Sending" before the desktop answers
- **AND** the next card can be answered before that too
