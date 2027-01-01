## MODIFIED Requirements

### Requirement: Attachment actions give feedback in the composer

Picking files ("Adding attachments...") SHALL mark the "Attach files" button busy, disable it, show its indicator there and run once while pending. A removed attachment SHALL leave the composer at once, and SHALL come back at its place when the removal fails. Their errors SHALL show in the alert area under the composer.

#### Scenario: Picking and removing attachments show progress and errors in the composer

- **WHEN** main's pick handler is held, and the user double-clicks "Attach files"
- **THEN** the button is disabled and busy and shows "Adding attachments", and main gets one call
- **WHEN** the pick fails
- **THEN** no attachment shows, and the error shows under the composer
- **WHEN** a file is attached, main's remove handler is held, and the user removes the file
- **THEN** the file is gone from the composer within 150 ms
- **WHEN** the removal fails
- **THEN** the file shows again, and the error shows under the composer

### Requirement: Dropped attachments give feedback in the composer

Files dropped on or pasted into the composer SHALL show there at once. Until main has them, the "Attach files" button SHALL be busy ("Adding attachments...") and Send SHALL wait. A second drop while one is pending SHALL still reach main. When main refuses files, they SHALL leave the composer and the error SHALL show in the alert area under it.

#### Scenario: Dropped attachments show progress, both drops run, and a failure shows under the composer

- **WHEN** main's add-attachments handler is held, and the user drops one PNG file on the composer and then a second one
- **THEN** each file shows in the composer within 150 ms of its drop, the "Attach files" button is busy, and main gets two calls
- **WHEN** main refuses both
- **THEN** no attachment shows, the button is not busy, and the error shows under the composer

### Requirement: Queued message actions give feedback on their row

Edit, Delete and Steer of a queued message SHALL show their result at once, as `sent-messages` says, and SHALL run once while pending. A failure SHALL bring the earlier state back, with the error directly under the row. Cancelling an edit ("Cancelling edit...") SHALL mark the "Editing queued message" bar busy, disable its Cancel, show the indicator there, run once while pending, and show its error under the bar.

#### Scenario: Failed queued actions show progress and the error on their row

- **WHEN** a thread has three queued messages, main's queue handlers are held, and the user double-clicks Delete on the first, Steer on the second and Edit on the third
- **THEN** within 150 ms of each click the first row is gone, the second is marked "Steering", and the third is in the composer with the "Editing queued message" bar
- **AND** main gets each call once
- **WHEN** main refuses all three
- **THEN** all three rows show as before, each with its own error under it, and the bar is gone

#### Scenario: A failed cancel of a queued edit shows progress and the error on the editing bar

- **WHEN** a running thread has a queued follow-up, the user clicks its Edit button and the "Editing queued message" bar shows, then main's cancel-edit handler is held and set to fail with "forced cancel failure", the user double-clicks the bar's Cancel button, and the handler is released
- **THEN** main's cancel-edit handler has been called exactly once
- **AND** while held the bar has `aria-busy="true"`, its Cancel button is disabled, and it shows a status whose name starts with "Cancelling edit"
- **AND** after release the bar is still shown and an alert containing "forced cancel failure" is shown directly under the bar

### Requirement: Answers to a question give feedback where the question is shown

Answering a text prompt or a sidebar quick answer ("Answering...") SHALL run once while pending. While it is pending, the prompt or quick-answer group SHALL have `aria-busy="true"`, its buttons SHALL be disabled, and it SHALL show the pending indicator. A failure SHALL show inside the prompt, or directly after the quick-answer group. An answer sent from a question card SHALL close the card at once, as `user-questions` says; a failure SHALL show inside the card when it comes back.

#### Scenario: Held answers to a question card and a text prompt run once and failures show inside them

- **WHEN** the open thread shows a question card, main's answer handler is held, and the user ticks an option, types text and presses Enter twice
- **THEN** within 150 ms the card is gone and the transcript ends with the answer, marked "Sending"
- **AND** main gets one answer
- **WHEN** main refuses the answer and the card is still open
- **THEN** the card shows again with the same option ticked and the error inside it, and the text is in the message box
- **WHEN** a text prompt shows, main's answer handler is held, and the user double-clicks Submit
- **THEN** the prompt is busy with its buttons disabled, and main gets one answer
- **WHEN** main refuses it
- **THEN** the prompt is still shown with the error inside it

#### Scenario: A held quick answer runs once and a failure shows under its group

- **WHEN** quick answers are on, a thread has a marked select question with the options "Yes" and "No", the user opens the New thread screen, main's answer handler is held and set to fail with "forced quick answer failure", the user double-clicks "Yes" in the thread's quick-answer group in the sidebar, and the handler is released
- **THEN** while held the group has `aria-busy="true"`, its "Yes" and "No" buttons are disabled, it shows a status whose name starts with "Answering", and main's answer handler has been called exactly once
- **AND** after release the group is still shown and an alert containing "forced quick answer failure" is shown directly after it
