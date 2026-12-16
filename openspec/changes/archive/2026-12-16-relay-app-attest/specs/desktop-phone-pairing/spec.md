## MODIFIED Requirements

### Requirement: Pair a phone shows a one-time QR code and its expiry

While phone access is on and the bridge runs, Settings SHALL show a "Pair a phone" button. It SHALL show the pairing payload as a QR code named "Pairing code", and "Expires in m:ss" counting down to the secret's expiry. The panel SHALL close once a phone that used the code awaits confirmation, and SHALL show "This code expired." and no QR code once the expiry passes. A code SHALL pair at most one phone, and none after it expires.

#### Scenario: A pairing code shows its payload and expiry and works once

- **WHEN** the app starts with phone access on and connected to a local relay, with the pairing lifetime set to 15 seconds through `PI_APP_TEST_PAIRING_TTL_MS`, and the user clicks "Pair a phone"
- **THEN** the panel shows an image named "Pairing code" and the text "Expires in 0:1" followed by one digit
- **AND** the QR code read from the panel's pixels is a text that starts with `PIR:`
- **WHEN** a Rust test phone with no name pairs with that text through the local relay and gives up after 4 seconds without a snapshot, and then a second test phone with another key pairs with the same text
- **THEN** the panel closes, the dialog "Allow this phone?" shows "Unnamed phone", and the second phone prints `PHONE_FAIL relay closed 4446 not admitted`
- **WHEN** the user clicks Decline, and the first phone connects again without the secret
- **THEN** it prints `PHONE_FAIL relay closed 4447 not paired`, and Settings shows "No phone paired"
- **WHEN** the user clicks "Pair a phone" again, the test reads the QR code, and 16 seconds pass
- **THEN** the panel shows "This code expired." and no "Pairing code" image, and a test phone that pairs with the code read before the expiry prints `PHONE_FAIL relay closed 4446 not admitted`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "a pairing code shows its payload and expiry and works once"`

### Requirement: Settings shows the paired phone, and Revoke cuts it off for good

While the bridge runs, Settings SHALL show the paired phone with its name, "Paired" and the pairing date, "Connected" while its session is connected or "Last seen" and the date and time otherwise, and a Revoke button. With no paired phone it SHALL show "No phone paired". Revoke SHALL call `revokePhone` with the phone's key. Main SHALL show a change of the saved phones only after it has written the change to `remote-phones.json`.

#### Scenario: Settings shows the paired phone and Revoke cuts it off for good

- **WHEN** phone access is connected to a local relay, a Rust test phone named "Work phone" in interactive mode pairs, the user allows it, and the phone subscribes
- **THEN** the phone decrypts a `state_snapshot`, and Settings shows "Work phone" with "Connected"
- **WHEN** the phone closes
- **THEN** Settings shows "Last seen" for "Work phone" and no "Connected"
- **WHEN** the phone starts again in interactive mode without the secret and subscribes, the user clicks Revoke, and a thread is then renamed
- **THEN** Settings shows "No phone paired", the phone decrypts no message after the click, and within 10 seconds of the click it prints `PHONE_FAIL relay closed 4410 dropped`
- **WHEN** the app quits and starts again with the same profile, and the phone connects without the secret
- **THEN** Settings shows "No phone paired", and the phone prints `PHONE_FAIL relay closed 4447 not paired`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "settings shows the paired phone and revoke cuts it off for good"`

### Requirement: A newly paired phone takes over the room, and Revoke drops the phone at once

While a pairing code is valid and unused, the phone whose relay id is derived from its secret SHALL reach the desktop even when another phone holds the relay room. The other phone's socket SHALL be closed with 4403 `another phone connected`. Revoke SHALL close the revoked phone's relay socket with 4410 `dropped` at once.

#### Scenario: A newly paired phone takes over the room and a revoked phone is dropped at once

- **WHEN** phone access is connected to a local relay, an interactive Rust test phone named "Phone A" pairs with the test hook's payload while no other phone is in the room, the user allows it, and it subscribes
- **THEN** Phone A decrypts a `state_snapshot`
- **WHEN** the user clicks "Pair a phone", the test reads the QR code, and an interactive test phone named "Phone B", whose relay id is derived from that code's secret, pairs with it while Phone A stays connected
- **THEN** within 10 seconds Phone A prints `PHONE_FAIL relay closed 4403 another phone connected`, and the dialog "Allow this phone?" shows "Phone B"
- **WHEN** the user clicks Allow, and Phone B subscribes
- **THEN** Phone B decrypts a `state_snapshot`, and Settings shows "Phone B" with "Connected"
- **WHEN** the user clicks Revoke
- **THEN** within 5 seconds of the click Phone B prints `PHONE_FAIL relay closed 4410 dropped`, and Settings shows "No phone paired"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "a newly paired phone takes over the room and a revoked phone is dropped at once"`

## ADDED Requirements

### Requirement: Allowing or declining a new phone ends the paired phone's access

When a phone awaits confirmation while another phone is paired, the dialog SHALL also say `It replaces "<name>". "<name>" loses access even if you decline, and must pair again.`, with the paired phone's name. Allow SHALL make the new phone the only paired phone and revoke the old one. Decline SHALL revoke both, so Settings shows "No phone paired". The relay already replaced the old phone's key, so it refuses the old phone either way.

#### Scenario: Allowing a new phone replaces the paired phone, and declining removes both

- **WHEN** phone access is connected to a local relay, test phone "Phone A" has paired, been allowed, received a snapshot and closed, and test phone "Phone B" pairs with a new payload and waits 4 seconds
- **THEN** the dialog shows "Phone B" and the text `It replaces "Phone A". "Phone A" loses access even if you decline, and must pair again.`
- **WHEN** the user clicks Decline
- **THEN** Settings shows "No phone paired", and Phone A and Phone B each connect without the secret and print `PHONE_FAIL relay closed 4447 not paired`
- **WHEN** test phone "Phone C" pairs with a new payload, the user clicks Allow, and Phone C connects again without the secret
- **THEN** Phone C prints `PHONE_OK`, and no dialog text names a replaced phone
- **WHEN** test phone "Phone D" pairs with a new payload, the dialog shows `It replaces "Phone C". "Phone C" loses access even if you decline, and must pair again.`, the user clicks Allow, and Phone D connects again without the secret
- **THEN** Phone D prints `PHONE_OK`, Settings shows "Phone D" and not "Phone C", and Phone C connects without the secret and prints `PHONE_FAIL relay closed 4447 not paired`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "allowing a new phone replaces the paired phone, and declining removes both"`

## REMOVED Requirements

### Requirement: Allowing a new phone replaces the paired phone

**Reason**: Decline can no longer keep the old phone. The relay stores one phone key per room, and the new phone's attestation replaces the old key before the user answers (user decision, 2026-12-16).

**Migration**: Replaced by "Allowing or declining a new phone ends the paired phone's access". Its test `allowing a new phone replaces the paired phone, and declining keeps it` is renamed and rewritten.
