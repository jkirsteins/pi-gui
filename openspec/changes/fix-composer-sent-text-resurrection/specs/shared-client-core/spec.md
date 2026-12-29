## ADDED Requirements

### Requirement: Sent text never comes back into the composer from a late draft update

After a send, the core SHALL NOT adopt a host draft update of the source "persist", "state" or "command" whose text equals the text just sent to the same thread. The composer SHALL stay empty. The core SHALL still adopt such a text in another thread, and from any other source. This guard SHALL end when the composer text changes. After that, host draft updates are adopted as before.

#### Scenario: A draft save that reached the host before the send does not bring the sent text back

- **GIVEN** the user typed "sent text" and its debounced save reached the host
- **WHEN** the user sends, and only then the host's update holding "sent text" (new nonce) arrives, before or after the save's reply, followed by an update holding "" with the same nonce
- **THEN** the composer shows "" after every update, for each of the sources "persist", "state" and "command"
- **Verified by:** `cargo test -p pi-client-core --test draft_submit -- --exact a_draft_save_from_before_a_send_does_not_bring_the_sent_text_back`

#### Scenario: Typing after a send ends the guard

- **GIVEN** the user sent "sent text"
- **WHEN** the user types "next", its save is acknowledged, and then the host pushes a new draft "sent text" (new nonce, source "persist"), for example from another window
- **THEN** the composer shows "sent text"
- **Verified by:** `cargo test -p pi-client-core --test draft_submit -- --exact typing_after_a_send_lets_host_drafts_in_again`

#### Scenario: The guard does not reach another thread, another source or another text

- **GIVEN** the user sent "sent text" in thread A
- **WHEN** the composer shows thread B and the host pushes the draft "sent text" for B (new nonce, source "persist"), or, still in thread A, the host pushes "sent text" with the source "extension-editor-text", or, still in thread A, the host pushes "different draft" (new nonce) with the source "persist", "state" or "command"
- **THEN** the composer shows the pushed text in every case
- **Verified by:** `cargo test -p pi-client-core --test draft_submit -- --exact the_guard_takes_only_the_sent_text_of_the_sending_thread`

#### Scenario: Existing core draft behaviour still works

- **GIVEN** the core, window and phone core test suites, including drafts: typing saves, thread switch restores, a failed send puts its text back, and a queued message edit
- **WHEN** they run with the fix
- **THEN** they all pass
- **Verified by:** `cargo test -p pi-client-core -p pi-client-wasm -p pi-remote-core --all-features`

#### Scenario: Existing desktop draft flows still work in the real window

- **GIVEN** the Electron draft spec: typing saves, a held save does not undo a send, thread switches keep drafts, editor text replacements, queued actions
- **WHEN** it runs with the fix
- **THEN** every test passes, except the two failed-send tests that already fail on `jk` (tracked in TASK-473.33)
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-draft-sync.spec.ts --grep-invert "failed send|send that fails"`
