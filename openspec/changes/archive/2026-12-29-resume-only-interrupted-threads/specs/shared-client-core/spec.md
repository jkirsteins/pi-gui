## ADDED Requirements

### Requirement: A failed send's text goes back only to its own thread's composer

When a send settles without being taken after the composer has switched to another thread, the core SHALL leave the shown composer's text and saved draft unchanged. Main hands the failed text back to the draft of the thread it was sent to.

#### Scenario: A send that settles after a thread switch leaves the shown composer alone

- **WHEN** the core's composer shows thread E, the user types "unrelated 6" and sends it to E, then the composer switches to thread A with an empty draft, and the send to E then settles as not taken with no state
- **THEN** the settle shows nothing, A's composer text is empty, and the draft timer then saves nothing for A
- **Verified by:** `node scripts/check-cargo-test.mjs pi-client-wasm client_core a_send_that_settles_after_a_thread_switch_leaves_the_shown_composer_alone`
