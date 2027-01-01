## ADDED Requirements

### Requirement: The core keeps each failed message

The window and the phone SHALL get the same outcome from the same core code, as the user decided for TASK-473.3 on 2026-12-26. On both surfaces, when the desktop's answer says a message was not sent, the core SHALL keep its message id, thread, text and reason, whatever thread is open. It SHALL NOT keep an accepted message or one without text. It SHALL drop a kept message when its text is back in the composer, and SHALL keep at most the 50 newest.

#### Scenario: Failed messages are kept per thread with their reason

- **WHEN** sends A "one" for thread T, B "two" for thread U, C "three" for T and D "" for T begin, and A fails with "No API key", B fails with no reason, C is accepted and D fails
- **THEN** T has one failed message with A's id, "one" and "No API key", and U has one with B's id, "two" and "The message was not sent."
- **WHEN** the pending sends are cleared, as on a lost connection
- **THEN** both failed messages are still there
- **WHEN** A's is dropped and 51 more sends for T fail
- **THEN** the core holds the 50 newest failed messages, and B's is not one of them
- **Verified by:** `node scripts/check-cargo-test.mjs pi-client-core outgoing failed_messages_are_kept_per_thread_with_their_reason`

#### Scenario: The window's failed send is kept when its text cannot go back

- **WHEN** a `DesktopClient` sends "one", the user types "newer", and main answers with a state whose draft is "one" and the send error "No API key"
- **THEN** the composer text is "newer", and the thread's failed message has the message id of the `Submit` effect, "one" and "No API key"
- **WHEN** another `DesktopClient` sends "one", its composer stays empty, and main answers the same
- **THEN** the composer text is "one", and the thread has no failed message
- **Verified by:** `node scripts/check-cargo-test.mjs pi-client-wasm client_core a_failed_send_is_kept_when_its_text_cannot_go_back`
