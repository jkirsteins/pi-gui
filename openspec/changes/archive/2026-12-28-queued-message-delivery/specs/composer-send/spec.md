## ADDED Requirements

### Requirement: An edit overtaken by the delivery loses no text

When a queued message or shell command starts while the user edits it, the edit SHALL end, and a late Enter SHALL send nothing and run no command. The composer SHALL show the changed text, a blank line and the draft from before the edit, or only that draft if the text is the same apart from spaces and line breaks at its ends. It SHALL keep the attachments from before the edit and those added during it, but not the delivered ones.

#### Scenario: An overtaken edit gives the drafts and attachments back

- **GIVEN** conversation owners with a fake driver, each with a running thread, the draft "earlier" with the image E, the queued message "queued" with the image Q, and an open edit of "queued"
- **WHEN** the message is delivered and the user changed nothing
- **THEN** the draft is "earlier" and the attachments are E
- **WHEN** in a second conversation the user changed the text to "changed" and added the image N before the delivery
- **THEN** the draft is "changed", a blank line and "earlier", and the attachments are N and E
- **WHEN** in a third conversation the user sends "changed", and the driver refuses the queue change with "The queued message is gone."
- **THEN** the draft and the attachments are the changed text with "earlier" below it and E, the thread has no error, the transcript entry still has the text "queued", and the driver got no other message
- **WHEN** in a fourth conversation the message was delivered, the thread is idle again, and the window sends "changed" as the edit of "queued"
- **THEN** the draft is "changed", a blank line and "earlier", and the driver got no message
- **WHEN** in a fifth conversation the user only put spaces in front of "queued" before the delivery
- **THEN** the draft is "earlier"
- **WHEN** in a sixth conversation the user sends "/name New Title" as the edit of "queued", and the message is delivered while the app waits for the session
- **THEN** the thread is not renamed, and the draft is "/name New Title", a blank line and "earlier"
- **WHEN** in a seventh conversation the queued message is the shell command "!echo hi", and it starts
- **THEN** the draft is "earlier", the attachments are E, and the transcript has no user message for the command
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/overtaken-edit.spec.ts -g "an overtaken edit gives the drafts and attachments back"`

#### Scenario: Text typed just before the delivery stays in the composer

- **WHEN** in the real app a thread's reply is held, the user queues "queued", types the draft "earlier", opens the edit of "queued", waits until the composer shows "queued", types " more", and the reply is released before the window saved the text
- **THEN** the composer shows "queued more", a blank line and "earlier", also one second later, and the edit banner is gone
- **AND** the model got "queued" once and nothing with " more"
- **WHEN** the user presses Enter
- **THEN** the text in the composer is queued as one new message
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/queued-messages.spec.ts -g "text typed just before the delivery stays in the composer"`
