## ADDED Requirements

### Requirement: The desktop forgets a phone the relay no longer knows

When the relay reports a known phone, in `ready` or in a `known` message, and neither saved phone (paired or awaiting) has that relay id, the bridge SHALL forget every saved phone that has a relay id, exactly as Revoke does. Settings then shows "No phone paired", and no `push` or `badge` text goes out for that phone. A saved phone with no relay id SHALL stay. A `ready` with no `known` field SHALL change nothing.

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
- **THEN** its output has a `saved` with no paired and no awaiting phone, and `drop` texts for `idQ` and `idP`
- **AND** a following `push` input and a badge count change send no `push` and no `badge` text
- **WHEN** a second bridge with paired phone P gets `ready` with `"known":"idP"`, and then `{"type":"known","known":null}`
- **THEN** after the `ready` it still has P, and after the `known` message its output has a `saved` with no paired phone
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_phone_the_relay_does_not_know_is_forgotten_and_gets_no_push`

#### Scenario: The bridge keeps its phones when the relay knows one of them, does not report, or the phone has no relay id

- **WHEN** a bridge with paired phone P (relay id `idP`) and awaiting phone Q (relay id `idQ`) gets `ready` with `"known":"idQ"`
- **AND** a bridge with paired phone P gets `{"type":"ready","phone":false,"version":2}` with no `known` field, and another gets `ready` with no `version` and no `known`
- **AND** a bridge with a paired phone that has no relay id gets `ready` with `"known":null`
- **THEN** none of these bridges outputs a `saved` or a `drop`, and each still has its phones
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge the_bridge_keeps_phones_the_relay_knows_or_does_not_report`
