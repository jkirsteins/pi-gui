## ADDED Requirements

### Requirement: The phone may send its name in the handshake

`Hello` SHALL have an optional `name`. The crate SHALL offer `initiate_with_name`, which puts the name in the first handshake message, and `initiate` SHALL be `initiate_with_name` with no name. The desktop's `Accepted` result SHALL carry the name as the phone sent it. A `Hello` without a name SHALL serialize with no `name` key, so a phone that sends no name sends the same bytes as before this change.

#### Scenario: The phone's name reaches the desktop, and a phone without a name sends the old bytes

- **WHEN** one phone pairs with `initiate_with_name` and the name "Ana's iPhone", and another phone pairs with `initiate`, and the desktop's `respond` reads the first message of each
- **AND** `initiate` and `initiate_with_name` with no name run with the phone key `[3; 32]`, the desktop key `[2; 32]`, the secret `[5; 16]`, the versions 1 to 1 and the seed `[9; 32]`
- **THEN** the first `Accepted` has the name "Ana's iPhone" and the second has no name
- **AND** both first messages equal, byte for byte, the first message that `initiate` made with the same inputs before this change (at `jk` commit `0f0f7a89`), recorded in the test as hex
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol pairing the_phone_name_reaches_the_desktop_in_the_handshake`
