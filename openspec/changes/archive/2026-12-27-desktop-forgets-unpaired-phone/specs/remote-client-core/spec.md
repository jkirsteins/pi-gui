## ADDED Requirements

### Requirement: Unpair tells the relay first when the phone is proven

When the core gets `Unpair` while it has credentials, its socket is open, and the relay sent `presence` on that socket, the core SHALL send the text `{"type":"unpair"}` on that socket and only then close it. In any other state it SHALL send no `unpair` text. The rest of `Unpair` SHALL stay as it is: the core forgets its credentials, closes the socket and never connects again by itself.

#### Scenario: Unpair sends the relay unpair before the close only on a proven socket

- **WHEN** a paired core is online (the relay sent `presence` on its socket) and gets `Unpair`
- **THEN** its last text is `{"type":"unpair"}` on the current connection, the shell gets that text before the `Close` of that connection, and the store is deleted
- **WHEN** a paired core whose socket closed with 1006 and is waiting to reconnect gets `Unpair`, and another paired core whose new socket got its `challenge` but no `presence` yet gets `Unpair`
- **THEN** neither sends a `{"type":"unpair"}` text, and both delete the store
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core unpair_relay unpair_tells_the_relay_first_only_on_a_proven_socket`
