## ADDED Requirements

### Requirement: The core makes the id of each sent message

`pi-client-core` SHALL make the id of each message sent in an open thread, on both surfaces, as `m-` and the 32 lowercase hex characters of 16 random bytes. The surface SHALL give new random bytes for each send.

#### Scenario: A window send carries an id made from the surface's random bytes

- **WHEN** a `DesktopClient` begins a send with 16 bytes of the value 171 (`ab` in hex), and a new `DesktopClient`, as after a restart, begins its first send with 16 bytes of the value 1
- **THEN** the `Submit` effects carry the message ids `m-` and 16 times `ab`, and `m-` and 16 times `01`
- **AND** both effects have the same window send number, 1
- **Verified by:** `node scripts/check-cargo-test.mjs pi-client-wasm client_core a_window_send_carries_an_id_made_from_the_random_bytes`
