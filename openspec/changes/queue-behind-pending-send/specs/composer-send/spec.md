## ADDED Requirements

### Requirement: A pending send does not block the next one

A send SHALL count as pending from the click or Enter until main answers it, or, for a thread that was not running, until it shows as running, whichever comes first. While a send is pending, the Send button SHALL show the status "Sending..." after 150 ms. The next message SHALL show as "Sending" in the transcript within 150 ms, and the composer SHALL be empty again. Commands that only the window handles SHALL run at once. Send or Enter with an empty composer SHALL send nothing.

#### Scenario: The next message goes out behind a held one in the real window

- **GIVEN** a thread in the real app where pi holds the first message before its turn starts
- **WHEN** the user sends "first message" with the image "one.png" by a double click on "Send message"
- **THEN** pi gets "first message" once, with "one.png" only, and a status whose name starts with "Sending" is shown
- **WHEN** the user adds the image "two.png", types "second message" and presses Enter
- **THEN** within 150 ms the transcript shows "second message" once, marked "Sending", and the composer has no text and no image
- **WHEN** the user types "/tree " and presses Enter
- **THEN** the thread tree dialog opens, and it can be closed
- **WHEN** the user types "typed since", opens another thread, and pi then starts the turn of the first message
- **THEN** pi's queue for the first thread gets "second message" once, as a follow-up, with "two.png" only
- **AND** the other thread gets no message, and the first thread's composer still shows "typed since" when the user opens it again

### Requirement: Messages of a thread reach pi in the order main got them

Main SHALL hand the messages of one thread to pi or to its queue in the order it got them, from the window and from the phone. Each SHALL start when the outcome of the one before is known. Each message SHALL carry only its own attachments. A failed message SHALL NOT stop the next one. A message that waits SHALL be saved like a sent message. Another thread SHALL NOT wait. An edit of a queued message, a card answer and a Retry SHALL NOT wait, so they MAY reach pi before a message that waits.

#### Scenario: Messages wait their turn and keep their own files

- **GIVEN** conversation owners with a fake driver, an idle thread T, and the first message "first" with the image "one" held before it reaches pi
- **WHEN** the image "two" is added, the window sends "second" with "two", the phone sends "third", and the window sends "other" in thread U
- **THEN** pi gets "other" at once and nothing else
- **WHEN** "first" is let go and pi starts its turn
- **THEN** pi gets "first" with "one" only, and T's queue has "second" with "two" only and then "third", both as follow-ups
- **WHEN**, separately, the second message is sent with Cmd+Enter
- **THEN** it is queued to steer the turn of "first"
- **WHEN**, separately, the first send is an extension command that does not end, and "second" is sent
- **THEN** "second" reaches pi or its queue while the command still runs
- **WHEN**, separately, the first send is a shell command that does not end, the composer has the image "one", and "second" is sent with "one"
- **THEN** the real driver reports the start of such a command while it runs and its thread is running, and after that report "second" is in the queue with "one" while the command still runs
- **WHEN** the image "later" is added, and the command then fails
- **THEN** the composer has the command's text again and the image "later" only

#### Scenario: A failed or ended first message does not lose the next one

- **GIVEN** "first" is held before it reaches pi, the window then sent "second", and the composer has the newer text "typed since"
- **THEN** the thread's unsent messages have "second" with its own attachments before "first" has an outcome
- **WHEN** pi refuses "first" with "boom"
- **THEN** "first" is kept as failed with "boom", pi gets "second", and the draft is still "typed since"

#### Scenario: A held send changes neither a later edit nor later text

- **GIVEN** a running thread with the queued message "queued"
- **WHEN** the window sends "first", and before main has handled it the user opens the edit of "queued"
- **THEN** the queue has "queued" and then "first", and the edit is still open
- **WHEN**, separately, the window sends `/name X`, and the user types "typed since" before main has handled it
- **THEN** the thread's name is "X" and the draft is "typed since"

## REMOVED Requirements

### Requirement: A send is pending until main takes the message

**Reason**: Its rule was that a second send does nothing while the first is pending. The user can now send the next message.

**Migration**: "A pending send does not block the next one" keeps the rule for how long a send is pending.
