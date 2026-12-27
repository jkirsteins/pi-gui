## ADDED Requirements

### Requirement: The desktop forgets a phone the relay no longer knows

When the relay reports a known phone (in `ready` or a `known` message) that no saved phone has as its relay id, the bridge SHALL forget each saved phone that has a relay id: the record, its registry entry and its session. It SHALL NOT close the relay socket or send `drop`. Then no `push` or `badge` goes to that phone. A phone with no relay id SHALL stay. A `ready` with no `known` SHALL change nothing.

#### Scenario: A phone that unpairs while the desktop is connected disappears from Settings at once

- **WHEN** phone access is connected to a local relay, test phone "Phone A" pairs with the test hook's payload, the user allows it, and Phone A receives a snapshot and closes
- **AND** Phone A connects again without the secret and with `--unpair`
- **THEN** Phone A prints `PHONE_FAIL relay closed 4410 dropped`, and within 5 seconds Settings shows "No phone paired", and `remote-phones.json` has no paired and no awaiting phone
- **AND** Phone A then connects without the secret and prints `PHONE_FAIL relay closed 4447 not paired`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "a phone that unpairs while the desktop is connected disappears from settings at once"`

#### Scenario: A phone that unpairs while the desktop is offline is forgotten on the next start

- **WHEN** phone access is connected to a local relay, test phone "Phone A" pairs, the user allows it, Phone A receives a snapshot and closes, and the app quits
- **AND** Phone A connects without the secret and with `--unpair`, and prints `PHONE_FAIL relay closed 4410 dropped`
- **AND** the app starts again with the same profile
- **THEN** within 15 seconds the status reads "Connected to relay", Settings shows "No phone paired", and `remote-phones.json` has no paired and no awaiting phone
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "a phone that unpairs while the desktop is offline is forgotten on the next start"`

#### Scenario: The bridge forgets the phones the relay does not know, and then sends no push

- **WHEN** a bridge with a paired phone P (relay id `idP`, a push token and a badge count) and an awaiting phone Q (relay id `idQ`) gets `ready` with `"known":"idR"`
- **THEN** its output has a `saved` with no paired and no awaiting phone, and no text to the relay
- **AND** a following `push` input, a badge count change, and the badge timer that was armed before the `ready` send no `push` and no `badge` text
- **WHEN** a second bridge with paired phone P gets `ready` with `"known":"idP"`, and then `{"type":"known","known":null}`
- **THEN** after the `ready` it still has P, and after the `known` message its output has a `saved` with no paired phone
- **WHEN** a third bridge with paired phone P (relay id `idP`) has an open session with P that has decrypted a message, and gets `{"type":"known","known":null}`
- **THEN** its output has `Phone` with `connected` false, a `saved` with no paired phone, and no `Close`, no `Connect` and no text to the relay
- **WHEN** a fourth bridge with paired phone P with no relay id and awaiting phone Q (relay id `idQ`), whose registry knows both, gets `ready` with `"known":null`
- **THEN** its output has a `saved` that still has P as the paired phone, no awaiting phone, and a registry that still knows P and no longer knows Q
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_phone_the_relay_does_not_know_is_forgotten_and_gets_no_push`

#### Scenario: The bridge keeps its phones when the relay knows one of them, does not report, or the phone has no relay id

- **WHEN** a bridge with paired phone P (relay id `idP`) and awaiting phone Q (relay id `idQ`) gets `ready` with `"known":"idQ"`
- **AND** a bridge with paired phone P gets `{"type":"ready","phone":false,"version":2}` with no `known` field, and another gets `ready` with no `version` and no `known`
- **AND** a bridge with a paired phone that has no relay id gets `ready` with `"known":null`
- **THEN** none of these bridges outputs a `saved` or a `drop`, and each still has its phones
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge the_bridge_keeps_phones_the_relay_knows_or_does_not_report`
