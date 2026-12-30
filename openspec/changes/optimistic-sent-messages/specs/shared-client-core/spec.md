## MODIFIED Requirements

### Requirement: A failed send's text goes back only to its own thread's composer

When a send settles without being taken after the composer has switched to another thread, the core SHALL leave the shown composer's text and saved draft unchanged. Main keeps a failed message with the thread it was sent to, and hands the text of a failed command back to that thread's draft.

#### Scenario: A send that settles after a thread switch leaves the shown composer alone

- **WHEN** the core's composer shows thread E, the user types "unrelated 6" and sends it to E, then the composer switches to thread A with an empty draft, and the send to E then settles as not taken with no state
- **THEN** the settle shows nothing, A's composer text is empty, and the draft timer then saves nothing for A

## REMOVED Requirements

### Requirement: The core keeps each failed message

**Reason**: It dropped a failed message when its text went back into the composer, and kept only the 50 newest. Failed messages now stay until Retry or Edit.
**Migration**: See `sent-messages`, "A message that fails to send stays in the transcript".
