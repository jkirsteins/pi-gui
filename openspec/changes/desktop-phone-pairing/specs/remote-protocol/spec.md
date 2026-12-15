## ADDED Requirements

### Requirement: The phone may send its name in the handshake

`Hello` SHALL have an optional `name`. The crate SHALL offer `initiate_with_name`, which puts the name in the first handshake message, and `initiate` SHALL be `initiate_with_name` with no name. The desktop's `Accepted` result SHALL carry the name as the phone sent it. A `Hello` without a name SHALL serialize with no `name` key, so a phone that sends no name sends the same bytes as before this change.

#### Scenario: The phone's name reaches the desktop, and a phone without a name sends the old bytes

- **WHEN** one phone pairs with `initiate_with_name` and the name "Ana's iPhone", and another phone pairs with `initiate`, and the desktop's `respond` reads the first message of each
- **AND** `initiate` and `initiate_with_name` with no name run with the same keys, secret and seed
- **THEN** the first `Accepted` has the name "Ana's iPhone" and the second has no name
- **AND** the two runs with the same seed give byte-identical first messages, and the JSON of a `Hello` with no name has no `name` key
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol pairing the_phone_name_reaches_the_desktop_in_the_handshake`
