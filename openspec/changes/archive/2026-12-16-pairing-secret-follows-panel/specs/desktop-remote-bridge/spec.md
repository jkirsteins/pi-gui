## ADDED Requirements

### Requirement: The bridge cancels a pairing code on request

The `pairing` output SHALL carry the secret's `phone_id`. On `cancel_pairing` with a phone id, the bridge SHALL remove that pending secret. When the relay admit is for that id, the bridge SHALL clear it and, while signed in, send `admit` for it with `ms` 0. Nothing else SHALL change.

#### Scenario: A cancelled pairing code is refused and its admit ends

- **WHEN** a bridge starts from saved phones whose paired phone is P, its connection gets `ready` with `"version":2`, and main sends `create_pairing` twice, giving code X and then code Y
- **THEN** each `pairing` output has `phone_id` equal to the phone id of its payload's secret
- **WHEN** main sends `cancel_pairing` for X's phone id
- **THEN** the bridge sends no text, and the saved phones it reports hold Y's secret and not X's
- **WHEN** main sends `cancel_pairing` for Y's phone id
- **THEN** in that step it sends a text that parses as `{"type":"admit","phone":"<Y's phone id>","ms":0}`, and the saved phones it reports hold no pending secret
- **AND** phones that then pair with X and with Y each get a refused reply and open no session
- **WHEN** main sends `create_pairing` for code Z, the connection is lost, and main sends `cancel_pairing` for Z's phone id
- **AND** main sends `create_pairing` for code Z2, a new connection opens and gets the relay's challenge, main sends `cancel_pairing` for Z2's phone id, and that connection then gets `ready` with `"version":2`
- **THEN** neither cancel step sends any text, and the `ready` step sends no `admit`
- **WHEN** main sends `create_pairing` for code V, phone W pairs with V and awaits confirmation, and main sends `cancel_pairing` for V's phone id and then for an id that no code has
- **THEN** both cancels give no output
- **AND** the saved phones still have P as the paired phone and W as the awaiting phone, and the registry still knows P and W
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_cancelled_pairing_code_is_refused_and_its_admit_ends`

### Requirement: A starting bridge drops leftover pairing codes

A bridge SHALL drop every pending secret of the saved phones it starts from, and report its saved phones without them on its first step. The paired and awaiting phones SHALL stay.

#### Scenario: A new bridge drops the pending pairing secrets it was saved with

- **WHEN** a bridge gets `create_pairing` for code V, phone W pairs with V and awaits confirmation, main sends `create_pairing` for code X and then for code Y, and a new bridge starts from the saved phones last reported, which hold X's and Y's secrets
- **THEN** the new bridge's first step reports saved phones with no pending secret and with W as the awaiting phone
- **WHEN** its connection gets `ready` with `"version":2`
- **THEN** it sends no `admit`
- **AND** phones that pair with X and with Y each get a refused reply and open no session, and W's handshake without a secret opens a session
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_new_bridge_drops_pending_pairing_secrets`

## MODIFIED Requirements

### Requirement: The renderer gets phone access only through validated calls

The renderer SHALL reach phone access only through `setPhoneAccessEnabled`, `setRemoteRelayUrl`, `createPhonePairing`, `cancelPhonePairing`, `confirmPhone` and `revokePhone`. Main SHALL accept only a boolean `enabled`, a `url` of 1 to 200 characters, a `key` of 43 base64url characters and an `id` of 22 base64url characters. Only the calling window SHALL get a pairing code. The architecture checks SHALL pass.

#### Scenario: Only valid values pass, and the architecture checks pass

- **WHEN** the IPC validation for `setPhoneAccessEnabled` gets `true`, `false`, `"true"`, `1`, `null` and no value
- **AND** the validation for `setRemoteRelayUrl` gets `"wss://relay.example"`, a string of 200 characters, `""`, a string of 201 characters, `1`, `null` and no value
- **AND** the validation for `confirmPhone` and `revokePhone` gets a key of 43 base64url characters, keys of 42 and 44 such characters, 43 characters that include `+`, `43`, `null` and no value
- **AND** the validation for `cancelPhonePairing` gets an id of 22 base64url characters, ids of 21 and 23 such characters, 22 characters that include `+`, `22`, `null` and no value
- **THEN** it accepts only `true`, `false`, the two URL strings, the 43-character key and the 22-character id, and rejects the rest
- **AND** `pnpm check:architecture` and `pnpm test:guards` pass
- **Verified by:** `pnpm check:architecture && pnpm test:guards && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/ipc-request-validation.spec.ts -g "phone access calls accept only valid values"`

#### Scenario: Main refuses an invalid pairing code id from a window

- **WHEN** the app starts with a new profile, and the window calls `cancelPhonePairing` with `"bad"`, an id of 21 base64url characters, an id of 23 such characters, 22 characters that include `+`, and the number `22`
- **THEN** each call is rejected with an error that contains `id must be a pairing code id`
- **AND** a call with an id of 22 base64url characters resolves
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "main refuses an invalid pairing code id"`
