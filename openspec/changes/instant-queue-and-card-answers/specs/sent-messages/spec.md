## MODIFIED Requirements

### Requirement: A sent message shows in the transcript at once

When the user sends a message in an open thread, the desktop window and the phone SHALL show it at the end of the transcript, with its text and marked "Sending", within 150 ms and before the host answers. The host's copy, matched by message id, SHALL take its place: its row in the transcript, or its queued row when a turn runs. Until then the message SHALL show exactly once. The core SHALL decide this for both surfaces. Slash and shell commands are not messages.

#### Scenario: The window shows a held message at once and the confirmed one takes its place

- **WHEN** main's send handler is held, and the user sends "hello there" in an idle thread
- **THEN** within 150 ms the transcript ends with a user row "hello there" marked "Sending", and the composer is empty
- **WHEN** the handler is released and the reply has ended
- **THEN** the transcript has "hello there" once, with no mark, in the same DOM element, above the reply
- **AND** the row was in the document in every animation frame since it first showed

#### Scenario: Both surfaces show a message once in every order of updates

- **WHEN** the shared core suite, on each surface, sends "hello", and the host then (a) lists it in the transcript and answers, (b) lists it in the queue, answers, takes it out of the queue and then lists it in the transcript, or (c) lists it in the transcript, takes it out again and refuses it
- **THEN** the first view after the send shows it as sending
- **AND** every later view has "hello" exactly once: in (a) as sending and then as the host's row, in (b) as sending, then as queued and then as the host's row, and in (c) as sending or the host's row and then as failed

#### Scenario: The phone gets the message before its answer

- **WHEN** a paired test phone is subscribed to a thread, and sends one message while it is idle and queues one while it runs
- **THEN** for each, the first update that has the message's id in the transcript or the queue comes before the `ok` answer

## ADDED Requirements

### Requirement: A queued message stays in the transcript until pi takes it

A queued message SHALL show at the end of the transcript, in queue order, above the messages that are still sending. It SHALL be marked "Queued", or "Steering" when it steers the turn, and SHALL show its text, its attachments, and the Steer, Edit and Delete that the host allows for it. When pi takes it, its transcript row SHALL take its place. Until then it SHALL show exactly once in every view. There SHALL be no other list of queued messages. The core SHALL decide this for both surfaces.

#### Scenario: A queued message moves through the transcript in the window

- **WHEN** a reply runs, and the user sends a message with an image
- **THEN** the transcript ends with the message and its image, marked "Queued", with Steer, Edit and Delete
- **AND** no list of queued messages shows above the message box
- **WHEN** the reply ends and pi takes the message
- **THEN** the message shows once, below that reply, with its image and with no mark or queue action
- **AND** the message was in the transcript in every animation frame since it was sent

### Requirement: A change to a queued message shows at once

Steer, Edit and Delete SHALL show their result before the host answers. Steer SHALL mark the message "Steering". Edit SHALL put its text into the composer, and in the window its attachments too. On the phone these SHALL stay with the message. Sending it SHALL show the new text in the row and the earlier draft in the composer. Delete SHALL take the row away. A refused change SHALL bring the row back in place, with the error. A change of one message SHALL NOT block a change of another.

#### Scenario: Both surfaces show a queue change at once and take it back when it fails

- **WHEN** the shared core suite, on each surface, steers one queued message, deletes a second and sends an edit of a third, and the host holds all three
- **THEN** the next view after each action shows its result, and the other rows still offer their actions
- **WHEN** the host refuses all three
- **THEN** all three rows are as before, in the same order, and each error shows
- **AND** the composer holds the edited text above the draft from before the edit
- **WHEN** the user does the same again and the host accepts
- **THEN** no view shows an earlier state again

#### Scenario: Text typed right after Edit stays

- **WHEN** the user clicks Edit on a queued message in the window, types more before main answers, and main then answers
- **THEN** the composer shows the queued text with what the user typed
