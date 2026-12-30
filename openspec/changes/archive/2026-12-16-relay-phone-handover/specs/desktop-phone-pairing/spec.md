## ADDED Requirements

### Requirement: A newly paired phone takes over the room, and Revoke drops the phone at once

While a pairing code is valid and unused, the phone whose relay id is derived from its secret SHALL reach the desktop even when another phone holds the relay room. The other phone's socket SHALL be closed with 4403 `another phone connected`. Revoke SHALL close the revoked phone's relay socket with 4410 `dropped` at once. A phone with a random relay id, like an older phone core, SHALL still pair while no other phone is in the room.

#### Scenario: A newly paired phone takes over the room and a revoked phone is dropped at once

- **WHEN** phone access is connected to a local relay, an interactive Rust test phone named "Phone A" with a random relay id pairs with the test hook's payload while no other phone is in the room, the user allows it, and it subscribes
- **THEN** Phone A decrypts a `state_snapshot`
- **WHEN** the user clicks "Pair a phone", the test reads the QR code, and an interactive test phone named "Phone B", whose relay id is derived from that code's secret, pairs with it while Phone A stays connected
- **THEN** within 10 seconds Phone A prints `PHONE_FAIL relay closed 4403 another phone connected`, and the dialog "Allow this phone?" shows "Phone B"
- **WHEN** the user clicks Allow, and Phone B subscribes
- **THEN** Phone B decrypts a `state_snapshot`, and Settings shows "Phone B" with "Connected"
- **WHEN** the user clicks Revoke
- **THEN** within 5 seconds of the click Phone B prints `PHONE_FAIL relay closed 4410 dropped`, and Settings shows "No phone paired"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "a newly paired phone takes over the room and a revoked phone is dropped at once"`

### Requirement: A relay without handover support shows as out of date

When the relay's `ready` has no `version`, the phone access status SHALL read "Relay out of date. A new phone can pair only while no other phone is connected." The phone block SHALL still show, and a phone SHALL still pair while no other phone is in the room.

#### Scenario: A relay without handover support shows out of date and still pairs when the room is free

- **WHEN** the app starts with phone access on and its relay URL set to a local relay that runs the relay code of commit `72412d28`, which has no handover support
- **THEN** within 15 seconds the status reads "Relay out of date. A new phone can pair only while no other phone is connected.", and the "Pair a phone" button shows
- **WHEN** a test phone whose relay id is derived from the secret pairs with the test hook's payload while no other phone is in the room, the user allows it, and the phone connects again without the secret
- **THEN** it prints `PHONE_OK` with a `state_snapshot`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "a relay without handover support shows out of date and still pairs when the room is free"`
