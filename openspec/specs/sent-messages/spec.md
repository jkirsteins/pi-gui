# sent-messages Specification

## Purpose

How the messages a user sends show in the transcript of the desktop window and of the phone app, from the tap until the host has them, and what happens when a send fails. What the phone does when the desktop refuses an upload is in `remote-client-core`.

## Requirements

### Requirement: A sent message shows in the transcript at once

When the user sends a message in an open thread, the desktop window and the phone SHALL show it at the end of the transcript, with its text and marked "Sending", within 150 ms and before the host answers. The host's copy, matched by message id, SHALL take its place: its row in the transcript, or its row in the list of queued messages when a turn runs. Until then the message SHALL show exactly once. The core SHALL decide this for both surfaces. Slash and shell commands are not messages.

#### Scenario: The window shows a held message at once and the confirmed one takes its place

- **WHEN** main's send handler is held, and the user sends "hello there" in an idle thread
- **THEN** within 150 ms the transcript ends with a user row "hello there" marked "Sending", and the composer is empty
- **WHEN** the handler is released and the reply has ended
- **THEN** the transcript has "hello there" once, with no mark, in the same DOM element, above the reply
- **AND** the row was in the document in every animation frame since it first showed

#### Scenario: Both surfaces show a message once in every order of updates

- **WHEN** the shared core suite, on each surface, sends "hello", and the host then (a) lists it in the transcript and answers, (b) lists it in the queue and answers, or (c) lists it in the transcript, takes it out again and refuses it
- **THEN** the first view after the send shows it as sending
- **AND** every later view has "hello" exactly once: in (a) as sending and then as the host's row, in (b) as sending and then in the queue, and in (c) as sending or the host's row and then as failed

#### Scenario: The phone gets the message before its answer

- **WHEN** a paired test phone is subscribed to a thread, and sends one message while it is idle and queues one while it runs
- **THEN** for each, the first update that has the message's id in the transcript or the queue comes before the `ok` answer

### Requirement: A message that fails to send stays in the transcript

A message that the host refuses, or that pi did not save, SHALL stay at the end of the transcript with a red "Failed to send", the reason, Retry and Edit. It SHALL NOT go into the composer on its own. Retry SHALL send it again with its attachments and its id, and pi SHALL get it at most once. Edit SHALL move its text and attachments into the composer, above what is there. Failed messages SHALL survive an app restart, with no limit on their number.

#### Scenario: A failed message survives a restart of the desktop app and is retried or edited

- **WHEN** pi refuses "with picture", sent with one image, and then "second try", both with "No API key"
- **THEN** the transcript ends with both, each with "Failed to send" and "No API key", the composer is empty, and no error shows under it
- **WHEN** the app quits and starts again, pi now takes messages, and the user double-clicks Retry on "with picture"
- **THEN** the model gets "with picture" once, with its image, and the transcript shows it once and not as failed
- **WHEN** the user types "typed" and clicks Edit on "second try"
- **THEN** the composer holds "second try", a blank line and "typed", and no failed message is left
- **WHEN** pi refuses "third" and "fourth", each sent with one image, main's edit handler is held, the user clicks Edit on both, and the handler is released
- **THEN** the composer holds both texts and both images, and no failed message is left

#### Scenario: A message is failed when pi's process ends before it saved it

- **GIVEN** a project extension whose hook runs after pi accepted or started a message and before pi saved it, and kills the pi process there
- **WHEN** the user sends "die after accept" in an idle thread
- **THEN** the transcript shows "die after accept" once, as failed with "The pi runtime process exited", and the composer is empty
- **WHEN** the extension's hook is off and the user clicks Retry
- **THEN** the session file has "die after accept" once
- **WHEN** the user queues "die queued" while a reply runs, and the hook kills the process when pi starts "die queued", before pi saved it
- **THEN** the composer holds "die queued", and the transcript has no row for it
- **WHEN** the user clears the composer and queues "die saved" and "still waiting" while a reply runs, and the hook kills the process right after pi saved "die saved"
- **THEN** the composer holds only "still waiting", and the session file has "die saved" once

#### Scenario: The core gives failed messages the same rules on both surfaces

- **WHEN** the shared core suite, on each surface, sends "one", which the host refuses with "No API key", then types "typed" and presses Retry
- **THEN** one send goes out with the id and text of "one", its row shows as sending, and the composer still holds "typed"
- **WHEN** the host refuses it again, and the user presses Edit
- **THEN** the composer holds "one", a blank line and "typed", and no row for "one" is left

#### Scenario: Failed messages survive a restart of the phone app and end with the pairing

- **WHEN** the desktop refuses "one" and "look", which has a file, the user sends a text that is too long for one frame, and a new core starts with the same stores
- **THEN** the thread shows all three as failed, in that order, with their texts; the long one has the reason "Too long to send."
- **AND** "one" offers Retry and Edit, "look" offers only Edit and its reason says that the attachments are gone, and no command goes out on its own
- **WHEN** the user unpairs
- **THEN** no failed message is left in the core or in the stores

### Requirement: The desktop saves a message until pi has it

On the desktop, pi or the queue SHALL get a message only after it is in the saved data. It SHALL stay there until pi has saved it or the queue has it. A save that fails or takes over 2 seconds SHALL NOT hold the message back. A message still there when the app ended SHALL be failed after the next start, unless pi has saved it.

#### Scenario: Pi gets a message only after it is saved

- **WHEN** the user sends a message, queues one, or clicks Retry on a failed one, and the save has not ended
- **THEN** pi and the queue do not have the message
- **WHEN** the save ends
- **THEN** pi or the queue gets the message, and the saved data has its text in the message and not in a draft
- **WHEN** the save fails, or has not ended after 2 seconds
- **THEN** pi or the queue gets the message all the same

#### Scenario: A message and its image survive a killed app, and the image goes with the message

- **WHEN** the user sends "on its way" with one image, pi does not answer, and the app is killed and starts again
- **THEN** "on its way" shows once, as failed with "The app closed before the message was sent.", with its image, and the composer is empty
- **WHEN** the user pastes another image into the composer and removes it
- **THEN** the saved attachment files of the thread, with their backups, hold only the image of "on its way"
- **WHEN** the user clicks Retry and the reply has ended
- **THEN** the session file has "on its way" once, and no saved attachment file or backup holds an image
- **WHEN** the app is killed, the saved data from before the Retry is put back, and the app starts again
- **THEN** the transcript shows "on its way" once and not as failed

### Requirement: A saved image belongs to the composer or to one message

The desktop's saved attachments, with their backups, SHALL hold an image only while the composer, or a message on its way or failed, uses it. After any start, an image SHALL be only where it was: in the composer or on its message. A failed message with an attachment that was not saved SHALL say so and SHALL NOT offer Retry.

#### Scenario: A start after a kill puts each image where it belongs

- **WHEN** four failed messages have an image of 8 MiB each, and the app is killed and starts again
- **THEN** each of the four has its image
- **WHEN** pi has saved a message with an image, and the app is killed before the image left the saved attachments, or before it left their backup, and starts again
- **THEN** the image is neither in the composer nor in a saved attachment file or backup, and an image that was in the composer is still there
- **WHEN** the app is killed during a write of the saved attachments, and starts again
- **THEN** the unfinished file is gone, and the images saved before it are still there
- **WHEN** the app is killed when the text of a message was saved and its image was not, and starts again
- **THEN** the message is failed, its reason ends with "The attachments are gone.", and it offers Edit and no Retry

### Requirement: The phone app draws sent and failed messages

The iOS app SHALL draw the core's sending and failed rows at the end of the transcript.

#### Scenario: Sending and failed messages on the simulator

- **GIVEN** the app on the simulator, paired with the fake desktop, which holds the answer to "hold me" for 3 seconds, refuses "refuse me" once with "No API key", and refuses "change me" always
- **WHEN** the user sends "hold me"
- **THEN** its row shows "Sending", and then the message shows once with no mark
- **WHEN** the user sends "refuse me"
- **THEN** its row shows "Failed to send" and "No API key", and the composer is empty
- **AND** after a tap on Retry it shows once, with no mark
- **WHEN** the user sends "change me" and taps Edit on its failed row
- **THEN** the composer holds "change me" and the row is gone
