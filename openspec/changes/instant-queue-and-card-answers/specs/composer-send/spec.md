## MODIFIED Requirements

### Requirement: A message sent while pi is busy is queued

The system SHALL queue a message the user sends from the composer while pi still runs the thread's turn, also when the app shows the thread as idle. The message SHALL be handled like a message to a running thread: it waits as a follow-up, or, when the thread has an open question, it closes the question and steers the turn. The user SHALL NOT see the error "Session is already streaming".

#### Scenario: Reply while the app shows the thread idle

- **WHEN** a thread's turn runs a tool that waits on a choice shown as a card, the app is then told that the thread is idle while pi still runs the turn, and the user types a reply in the composer and sends it
- **THEN** no error is shown, the card closes, and the reply shows in the thread at once, marked "Steering" and not "Queued"
- **AND** the model's next request holds the tool's result followed by the reply, and the composer and the thread's saved draft are empty

## ADDED Requirements

### Requirement: A failed edit or command loses no input

When a command or an edit of a queued message fails, its text SHALL come above what the user typed since, and its attachments SHALL join the ones added since. After a failed edit, the draft and the attachments from before the edit SHALL be kept too.

#### Scenario: A failed edit or command loses no text and no image

- **WHEN** the user has a draft with an image, sends an edit of a queued message, attaches another image while it is sent, and the driver refuses the edit
- **THEN** the composer and the saved draft hold the edited text, a blank line and the draft, and all images once
- **WHEN**, separately, the user sends a command with an image, types and attaches another image while it is sent, and the command fails
- **THEN** the composer and the saved draft hold the command, a blank line and the typed text, and both images once
