## ADDED Requirements

### Requirement: A new phone gets nothing through until the user confirms it

A phone that pairs with a secret SHALL await confirmation. The bridge SHALL save it with its pairing time and its name without control characters, trimmed, at most 64 characters. Until it is confirmed, also after a restart, the bridge SHALL NOT report it connected, pass main its messages or send it anything. Confirming it SHALL make it the paired phone, revoke every other known device and pass main its latest `subscribe`. It SHALL set last seen when a session starts and ends.

#### Scenario: A new phone is held until it is confirmed and then replaces the paired phone

- **WHEN** a bridge starts from saved phones whose paired phone is A, and phone B pairs with the name "Ana's", the character U+0007, " iPhone", a line feed and 100 "x" characters, and sends `subscribe` with thread T, then `page_request`, then `subscribe` with no thread, while main sends a `state_snapshot`
- **AND** a new bridge starts from the saved phones last reported, B reconnects without the secret and sends `subscribe` with thread T, then `page_request`, then `subscribe` with no thread, main sends `confirm` for a key nobody has and then for B, and 5 seconds later the relay sends `phone-left`
- **AND** phone C then pairs without a name
- **THEN** after B pairs, the saved phones have A as the paired phone and B as the awaiting phone, with the name "Ana's iPhone" followed by "x" characters up to 64 characters in all, and the test clock's time as its pairing time
- **AND** before the confirm, neither bridge reports B connected, hands main a message, or sends a frame for main's `state_snapshot`
- **AND** the confirm for the unknown key gives no output
- **AND** the confirm for B reports B connected and hands main exactly one message, `subscribe` with no thread; the saved phones then have B as the paired phone with last seen at the confirm time, no awaiting phone, and A revoked, and A's next handshake is refused
- **AND** after `phone-left` the bridge reports B disconnected, and B's last seen is 5 seconds after the confirm
- **AND** C's awaiting record has no name
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_new_phone_is_held_until_it_is_confirmed`

### Requirement: Revoking a phone cuts it off at once and refuses it from then on

Revoking a device SHALL revoke its key and clear it as the paired or the awaiting phone. When it holds the current session, the bridge SHALL drop the session and reconnect to the relay at once, so the phone gets `desktop online`, starts a new handshake and is refused. A new phone that pairs while another phone awaits confirmation SHALL revoke the one that waited.

#### Scenario: A revoked phone is cut off and refused, and a newer awaiting phone revokes the older one

- **WHEN** paired phone A has an open session and its first frame decrypted, main sends `revoke` for A, then main sends a message, the new connection gets `ready`, and A sends a new first handshake message without a secret
- **AND** phone B pairs and awaits confirmation, and main sends `revoke` for B
- **AND** phone C pairs and awaits confirmation, the relay sends `phone-left`, and phone D pairs with another secret
- **THEN** on A's revoke the bridge reports A disconnected, closes the current connection and asks for a new connection in the same step, and its saved phones have no paired phone and A revoked
- **AND** main's message gives no frame, and A's new handshake gets a refused reply and opens no session
- **AND** on B's revoke the bridge closes the current connection and asks for a new one, reports nothing about B being connected, and its saved phones have no awaiting phone and B revoked
- **AND** after D pairs, D is the awaiting phone and C is revoked
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_revoked_phone_is_cut_off_and_refused`

### Requirement: The renderer gets phone access only through validated calls

The renderer SHALL reach phone access only through `setPhoneAccessEnabled(enabled)`, `setRemoteRelayUrl(url)`, `createPhonePairing()`, `confirmPhone(key)` and `revokePhone(key)`. Main SHALL accept `enabled` only as a boolean, `url` only as a string of 1 to 200 characters, and `key` only as 43 base64url characters. Only the calling window SHALL get a pairing payload; the rest of phone access reaches the renderer through the state push. The architecture checks SHALL pass.

#### Scenario: Only valid values pass, and the architecture checks pass

- **WHEN** the IPC validation for `setPhoneAccessEnabled` gets `true`, `false`, `"true"`, `1`, `null` and no value
- **AND** the validation for `setRemoteRelayUrl` gets `"wss://relay.example"`, a string of 200 characters, `""`, a string of 201 characters, `1`, `null` and no value
- **AND** the validation for `confirmPhone` and `revokePhone` gets a key of 43 base64url characters, keys of 42 and 44 such characters, 43 characters that include `+`, `43`, `null` and no value
- **THEN** it accepts only `true`, `false`, the two URL strings and the 43-character key, and rejects the rest
- **AND** `pnpm check:architecture` and `pnpm test:guards` pass
- **Verified by:** `pnpm check:architecture && pnpm test:guards && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/ipc-request-validation.spec.ts -g "phone access calls accept only valid values"`

## MODIFIED Requirements

### Requirement: The phone counts as connected only after its first frame decrypts

The bridge SHALL answer a phone's first handshake message with the reply from `pi-remote-protocol`. Unless the phone awaits confirmation, it SHALL report the phone connected only when a later frame decrypts in that session, and hand each decrypted message to main. It SHALL encrypt main's messages to the connected phone and drop them while no phone is connected. It SHALL drop the session on `ready`, `phone-joined`, `phone-left`, a frame that does not decrypt and a lost connection.

#### Scenario: A replayed handshake does not count as a connected phone

- **WHEN** a known phone sends its first handshake message, then a `subscribe` frame, and main sends a `state_snapshot`
- **AND** after `phone-joined` someone sends a copy of that first handshake message and then a frame that does not decrypt
- **AND** after `phone-left` main sends another message
- **THEN** the bridge sends the handshake reply and reports nothing about the phone until the `subscribe` frame decrypts, then reports the phone connected and hands `subscribe` to main
- **AND** the `state_snapshot` reaches the phone as one frame that the phone's session decrypts
- **AND** the copied handshake message gets a reply, but the bridge never reports the phone connected and hands nothing to main for it
- **AND** after `phone-left` it reports the phone disconnected and sends no frame for main's message
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_replayed_handshake_does_not_count_as_a_connected_phone`

### Requirement: The bridge makes pairing secrets and reports the device registry

The bridge SHALL start from the saved phones it is given: the device registry, the paired phone and the phone that awaits confirmation. When main asks for a pairing, it SHALL make a 16-byte secret that expires after 5 minutes, or after the config's `pairing_ttl_ms` when that is set. It SHALL return the pairing payload text, with the relay URL, the room id and its Noise public key, and the milliseconds until the secret expires. It SHALL report its saved phones as JSON each time they change.

#### Scenario: A phone pairs with a new secret and later reconnects from the reported registry

- **WHEN** main asks for a pairing, a phone pairs with that payload, a second payload is used 5 minutes and 1 ms after it was made, and a new bridge starts from the saved phones JSON last reported and the paired phone reconnects without a secret
- **AND** a bridge whose config sets `pairing_ttl_ms` to 2000 makes a payload that a phone uses 2001 ms later
- **THEN** the payload decodes to the bridge's relay URL, room id and Noise public key, and comes with `expires_in_ms` 300000
- **AND** the bridge reports its saved phones after making each secret and after the phone paired, and the pairing opens a session
- **AND** the late payload is refused, and so is the 2000 ms bridge's payload, which comes with `expires_in_ms` 2000
- **AND** the new bridge accepts the reconnecting phone
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_phone_pairs_and_later_reconnects_from_the_reported_registry`

### Requirement: Phone access is off by default and the bridge runs only while it is on

On macOS, Settings > General SHALL show a "Phone access" switch and a status: Off, Connecting, Connected to relay, Reconnecting, Can't reach the relay, Saved phones can't be read, or Stopped unexpectedly. Phone access SHALL be off, and the relay URL `wss://pi-relay.kirsteins.me`, for new profiles and profiles saved before phone access. Main SHALL run the bridge utility process "pi-gui remote bridge" only while phone access is on.

#### Scenario: Turning phone access on and off starts and ends the bridge

- **WHEN** the app starts with a new profile, and again with a profile whose saved ui-state predates phone access
- **THEN** each time the "Phone access" switch is off, the status reads "Off", the app's process metrics list no "pi-gui remote bridge" process, and the test hook reports the relay URL main would use as `wss://pi-relay.kirsteins.me`
- **WHEN** the app starts with a profile whose saved relay URL is a local relay, and the user turns the switch on
- **THEN** the status reads "Connected to relay" within 15 seconds, the metrics list a "pi-gui remote bridge" process of type "Utility" whose pid is not main's, and a phone socket in the desktop's room gets `desktop online`
- **WHEN** the user turns the switch off
- **THEN** the status reads "Off", that pid is no longer alive within 5 seconds, and the phone socket gets `desktop offline` within 5 seconds
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-bridge.spec.ts -g "turning phone access on and off starts and ends the bridge"`

## REMOVED Requirements

### Requirement: The renderer gets phone access only through one validated call

**Reason**: The renderer now has five phone access calls, not one.
**Migration**: Replaced by "The renderer gets phone access only through validated calls". Its check extends the same unit test.
