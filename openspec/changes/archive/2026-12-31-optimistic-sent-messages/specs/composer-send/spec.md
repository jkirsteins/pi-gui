## MODIFIED Requirements

### Requirement: A failed send keeps its text and its error

When main refuses or fails a slash command, a shell command or an edit of a queued message, the composer SHALL show its text again, with the error under it, also when main answers later than the draft-save delay. The text SHALL NOT replace text the user typed since. A failed message SHALL NOT go back into the composer. Sending SHALL NOT save the cleared composer as the thread's draft. Main SHALL clear the saved draft when it accepts a message or keeps it as failed.

#### Scenario: A slow send that fails

- **WHEN** the user types `/name` with no title, waits until main has saved it as the thread's draft, and sends it, and main answers the send one second after it has handled it
- **THEN** after the answer the composer shows `/name`, the error "Add a thread title after /name." is shown, and main's saved draft is `/name`
- **AND** the window sent no draft save of an empty composer after the send

## REMOVED Requirements

### Requirement: A failed send shows its error under the composer

**Reason**: A failed message shows its reason on its own row in the transcript. The error of a failed command stays under the composer, as "A failed send keeps its text and its error" says.
**Migration**: See `sent-messages`, "A message that fails to send stays in the transcript".

### Requirement: A failed send's text replaces only an older failed send's text

**Reason**: The text of a failed message no longer goes back into the composer, so two failed messages cannot compete for it.
**Migration**: See `sent-messages`. For commands, "A failed send keeps its text and its error" keeps the rule that typed text is not replaced.

### Requirement: A send cut off before pi took it is a failed send

**Reason**: The text no longer goes back into the composer.
**Migration**: See `sent-messages`, "A message that fails to send stays in the transcript", which covers a process that ends at any moment before pi saved the message.
