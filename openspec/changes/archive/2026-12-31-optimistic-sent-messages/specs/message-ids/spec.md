## MODIFIED Requirements

### Requirement: A message id is sent once

Main SHALL send a message id of a thread to pi at most once while its first send is in progress or was accepted. A repeat SHALL get the first send's answer. A failed send SHALL free its id. Main SHALL remember at least the 100 newest accepted ids until it quits.

#### Scenario: A repeated id is sent once, and a failed send frees its id

- **GIVEN** a conversation owner with a fake driver that records its calls
- **WHEN** a message with the id A is submitted to an idle thread, the same submit comes again before the driver answers, and once more after it answered
- **THEN** the driver got one send, with the message id A, and all three submits end without an error
- **WHEN** a message with the id B is submitted twice to a running thread
- **THEN** the driver's queue holds one message, with the id B
- **WHEN** the driver rejects the send of a message with the id C, and C is then submitted again and the driver takes it
- **THEN** the first submit leaves C as a failed message of the thread, the driver got C two times, no failed message is left, and the second submit ends without an error
- **WHEN** the driver answers a direct send with the id D with "Session is already streaming"
- **THEN** D is in the driver's queue once, and a repeat of D changes nothing
- **WHEN** `/name New title` is submitted twice with the id E
- **THEN** the thread is renamed once
- **WHEN** the text of A is submitted with the new id F
- **THEN** the driver gets it

#### Scenario: A repeated phone message gets the accepted answer, and an older phone still sends

- **WHEN** the phone command handler gets a `send` with a message id and one attachment, and gets it again while the attachment is being saved
- **THEN** both get `ok` true, the attachment is taken once, and the host gets one submit with that message id
- **WHEN** a new handler host, as after a restart, says that the thread already has that message, and the same command comes again
- **THEN** it gets `ok` true, its uploads are dropped, and the host gets no submit
- **WHEN** an older phone sends "one" and later "two", both with the command id `c1`
- **THEN** both get `ok` true, and the host gets both submits, with no message id

### Requirement: A delivered message is not shown as queued

The queue SHALL keep a queued message that pi starts until pi has saved it or an extension has handled it. A message that pi could not save SHALL stay in the queue and SHALL NOT start again on its own. Once a message was saved or handled, no update to the window or to the phone SHALL show it as queued. Its transcript entry SHALL appear once, with its attachments.

#### Scenario: A starting queued message leaves the queue only when it was saved or handled

- **WHEN** pi cannot write a sent message to the session file, and in the same run saves a message that an extension sent
- **THEN** the send is rejected with "pi could not save the message." and was never reported as taken
- **WHEN** pi starts the queued message A and cannot write it
- **THEN** the last published queue holds A, and A does not start again on its own
- **WHEN** pi starts the queued message B in an idle thread, and an extension's `input` hook handles it
- **THEN** the last published queue does not hold B

#### Scenario: A queued message with an image leaves the queue when it is delivered

- **WHEN** a paired test phone is subscribed to thread Alpha, Alpha's reply is held, the user queues "look at this" with an image from the composer, the test starts to record every push to the window and to the phone, and the reply is released
- **THEN** once the next turn started, the queue in the window and the queue on the phone are empty, and the transcript has "look at this" once, with its one image
- **AND** after no recorded push does the window's state, or the phone's state, hold the message in both the queue and the transcript
