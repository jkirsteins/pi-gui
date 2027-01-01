## MODIFIED Requirements

### Requirement: A delivered message is not shown as queued

The queue SHALL keep a queued message that pi starts until pi has saved it or an extension has handled it, and the app has been told so. From then on the window SHALL know it as taken until its transcript entry shows, so no update leaves it out. A message that pi could not save SHALL stay in the queue and SHALL NOT start again on its own. Once the app was told, no update to the window or to the phone SHALL show it as queued. Its transcript entry SHALL appear once, with its attachments.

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
