# desktop-remote-bridge Specification

## Purpose

The desktop end of the phone channel: a Rust bridge (`pi-remote-node`) in its own Electron utility process that signs into the relay, reconnects by itself, answers the paired phone's Noise handshake and passes decrypted messages to main. It is switched by one Phone access row in Settings, keeps its identity encrypted with `safeStorage`, and ships as one universal macOS addon.

## Requirements

### Requirement: The Rust bridge signs into the relay and sends heartbeats

The bridge in `crates/pi-remote-node` SHALL connect to `<relay URL without a trailing slash>/v1/rooms/<room id>/desktop`, where the room id is the unpadded base64url SHA-256 of its Ed25519 relay public key. It SHALL send `ping` when the socket opens and every 5 seconds. It SHALL answer the relay's challenge with an Ed25519 signature over `pi-relay-auth-v1\n<room id>\n<nonce>`. It SHALL report Connecting until the first `ready` and Connected after a `ready`.

#### Scenario: The bridge signs in and sends heartbeats

- **WHEN** the bridge starts with the relay URL `wss://relay.test/`, its socket opens, the relay sends `{"type":"challenge","nonce":"<n>"}` and then `{"type":"ready","phone":false}`, and 10 seconds of heartbeat ticks pass
- **THEN** it asks to connect to `wss://relay.test/v1/rooms/<room id>/desktop` with the room id made from its relay key, and reports Connecting
- **AND** it sends `ping` when the socket opens, then an `auth` message whose `key` is its Ed25519 public key and whose `signature` verifies over `pi-relay-auth-v1\n<room id>\n<n>`
- **AND** it reports Connected after `ready`, and sends `ping` at each 5-second tick
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge the_bridge_signs_in_and_sends_heartbeats`

### Requirement: The Rust bridge reconnects with backoff

After a lost connection the bridge SHALL wait a random delay between half and all of `min(1000 * 2^(n-1), 30000)` ms before attempt n, start again at attempt 1 after a `ready`, and report Reconnecting once a connection that reached `ready` is lost. It SHALL drop a socket after three heartbeat ticks with no message from the relay, also while it is connecting. On wake from sleep it SHALL open a new connection at once. It SHALL ignore events of a socket it has dropped.

#### Scenario: The bridge reconnects with backoff, after silence and on wake

- **WHEN** the bridge's connection fails again and again with the random bytes giving the smallest delays, then with the largest delays, then reaches `ready` and is closed once more
- **AND** a connection gets no message for three heartbeat ticks, once after the socket opened and once while it is still connecting
- **AND** the bridge is told the Mac woke, once while it waits to retry and once while it is connected
- **THEN** the delays before attempts 1 to 7 are 500, 1000, 2000, 4000, 8000, 15000 and 15000 ms with the smallest values, and 1000, 2000, 4000, 8000, 16000, 30000 and 30000 ms with the largest
- **AND** it reports Reconnecting after the closed connection that had reached `ready`, and the next delay is between 500 and 1000 ms
- **AND** after three silent ticks it closes that socket and waits to retry
- **AND** on wake it asks for a new connection at once, closing the connected socket first, and events of the old socket change nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge the_bridge_reconnects_with_backoff_after_silence_and_on_wake`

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

### Requirement: The bridge's TypeScript types are generated from Rust

The JSON types that pass between the Rust bridge and its JS shell SHALL be generated from the Rust types into `crates/pi-remote-node/generated/pi-remote-node.ts`, and the desktop SHALL use only those types for them.

#### Scenario: The committed types match the Rust types

- **WHEN** the types are generated from `crates/pi-remote-node/src/io.rs`
- **THEN** the output equals the committed `generated/pi-remote-node.ts` and declares `BridgeConfig`, `BridgeInput`, `BridgeOutput` and `RelayStatus`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node generated generated_types_match_the_rust_io`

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

### Requirement: The switch and the desktop identity survive a restart, and the keys are encrypted

Main SHALL save the switch with the ui-state. It SHALL make the desktop identity (a 32-byte Noise private key and a 32-byte Ed25519 relay key) once, and keep it in `remote-identity` in the profile, encrypted with Electron `safeStorage`. A restart with phone access on SHALL start the bridge with the same identity, so the room stays the same.

#### Scenario: The bridge comes back in the same room after a restart

- **WHEN** phone access is on and connected to a local relay, and the app quits and starts again with the same profile
- **THEN** without user action the status reads "Connected to relay", and a phone socket in the room of the first run gets `desktop online`
- **AND** the saved ui-state has phone access on
- **AND** `remote-identity` starts with `v10`, and holds neither private key as raw bytes or as hex, base64 or base64url text
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-bridge.spec.ts -g "the bridge comes back in the same room after a restart"`

### Requirement: A phone gets an encrypted answer from main through the relay

Main SHALL receive each message the bridge decrypts from the phone, and SHALL reach the phone only through the bridge. Main SHALL answer each `subscribe` through the phone view of the `desktop-remote-api` capability, so a profile with no threads gets `{"type":"state_snapshot","content":{"seq":1,"projects":[],"threads":[]}}` as the first answer of each phone connection.

#### Scenario: A Rust test phone pairs and gets an encrypted answer

- **WHEN** phone access is connected to a local relay, the test gets a pairing payload from main through the test hook, and the Rust test phone pairs with it and sends `subscribe` as its first frame
- **AND** the test phone then runs again with the same key, without the secret
- **THEN** each run decrypts a `state_snapshot` with `seq` 1 and no projects or threads, prints `PHONE_OK` and exits 0
- **AND** after the first run main reports the phone connected
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-bridge.spec.ts -g "a Rust test phone pairs and gets an encrypted answer"`

### Requirement: The desktop reconnects without user action

With phone access on, the desktop SHALL get back to "Connected to relay" by itself after network loss, a relay redeploy and wake from sleep. Main SHALL pass Electron's `powerMonitor` `resume` event to the bridge.

#### Scenario: The bridge reconnects after network loss, a relay restart and wake

- **WHEN** phone access is connected to a local relay, and the relay's processes are frozen with SIGSTOP for 25 seconds and then resumed
- **THEN** the status reads "Reconnecting" before they resume, and "Connected to relay" within 45 seconds after
- **WHEN** the relay is stopped and started again on the same port and state folder
- **THEN** the status reads "Reconnecting", then "Connected to relay" within 45 seconds of the relay being ready, and the Rust test phone, paired before, reconnects and prints `PHONE_OK`
- **WHEN** the test hook runs main's handler for `powerMonitor` `resume`
- **THEN** a phone socket in the room gets `desktop online` again within 3 seconds, and the status reads "Connected to relay"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-bridge.spec.ts -g "the bridge reconnects after network loss, a relay restart and wake"`

### Requirement: A bridge crash is shown and leaves the app working

When the bridge process exits while phone access is on and main did not stop it, main SHALL show "Stopped unexpectedly" and SHALL NOT start it again by itself. Threads and windows SHALL keep working. Turning the switch off and on again, or restarting the app, SHALL start a new bridge with the same identity and device registry.

#### Scenario: A killed bridge shows Stopped unexpectedly and the switch recovers it

- **WHEN** phone access is connected to a local relay, a Rust test phone has paired, and the bridge process is killed with SIGKILL
- **THEN** the status reads "Stopped unexpectedly" within 5 seconds, and for 5 more seconds no "pi-gui remote bridge" process appears
- **AND** the window stays open, and a thread sends a message to the scripted model and shows its reply
- **WHEN** the user turns the switch off and on again
- **THEN** the status reads "Connected to relay", and the Rust test phone reconnects without the secret and prints `PHONE_OK`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-bridge.spec.ts -g "a killed bridge shows Stopped unexpectedly and the switch recovers it"`

### Requirement: The packaged app loads the addon on arm64 and x64

Acceptance criterion 3 of TASK-360.4, set by the user, asks that the addon builds and loads in packaged pi-gui for macOS arm64 and x64, proven by a packaged-app smoke test. So the desktop build SHALL make one universal addon that holds an arm64 and an x86_64 slice, and the packaged macOS app SHALL carry it. A packaged app of either architecture SHALL load it in the bridge process and connect to the relay.

#### Scenario: The packaged arm64 and x64 apps connect to a local relay

- **WHEN** the check script builds the desktop, packages it for arm64 and for x64 into separate folders, and runs the packaged smoke test against each with a local relay, the x64 app under Rosetta
- **THEN** the built addon has exactly the architectures arm64 and x86_64
- **AND** in each app, main's `process.arch` is the packaged architecture, the bridge entry and addon lie inside the app bundle, and after the user turns phone access on in Settings the status reads "Connected to relay"
- **AND** the script exits non-zero when any of this fails
- **Verified by:** `node apps/desktop/scripts/check-packaged-remote-bridge.mjs`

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

Revoking a device SHALL revoke its key and clear it as the paired or the awaiting phone. When it holds the current session, the bridge SHALL drop the session and reconnect at once, so the phone is refused. A new phone that pairs while another phone awaits confirmation SHALL revoke the one that waited. Revoking the awaiting phone while another phone is paired SHALL also revoke the paired phone.

#### Scenario: A revoked phone is cut off and refused, and a newer awaiting phone revokes the older one

- **WHEN** paired phone A has an open session and its first frame decrypted, main sends `revoke` for A, then main sends a message, the new connection gets `ready`, and A sends a new first handshake message without a secret
- **AND** phone B pairs and awaits confirmation, and main sends `revoke` for B
- **AND** phone C pairs and awaits confirmation, the relay sends `phone-left`, and phone D pairs with another secret
- **AND** main sends `confirm` for D, phone E pairs with another secret and awaits confirmation, and main sends `revoke` for E
- **THEN** on A's revoke the bridge reports A disconnected, closes the current connection and asks for a new connection in the same step, and its saved phones have no paired phone and A revoked
- **AND** main's message gives no frame, and A's new handshake gets a refused reply and opens no session
- **AND** on B's revoke the bridge closes the current connection and asks for a new one, reports nothing about B being connected, and its saved phones have no awaiting phone and B revoked
- **AND** after D pairs, D is the awaiting phone and C is revoked
- **AND** on E's revoke the outputs hold a text that parses as `{"type":"drop","phone":"<id of E's secret>"}`, the saved phones have no paired phone and no awaiting phone, D and E are revoked, and D's next handshake gets a refused reply
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_revoked_phone_is_cut_off_and_refused`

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

### Requirement: The bridge admits the pairing phone and drops a revoked phone

While a pairing secret is valid and unused, the bridge SHALL keep the relay admitting the phone id derived from it, with `ms` set to the time left, also after a reconnect. When a phone pairs with it, the bridge SHALL end the admit with `ms` 0 and save the id as the record's `relay_id`. On revoke of a record with a `relay_id`, the bridge SHALL send `drop` with it before it closes the connection. A record with no `relay_id` SHALL get no `drop`.

#### Scenario: The admit follows the pairing code across a reconnect, and Revoke drops the saved relay id

- **WHEN** a bridge whose connection got `ready` with `"version":2` gets `create_pairing`, with the default lifetime of 300000 milliseconds
- **THEN** in the same step it sends a text that parses as `{"type":"admit","phone":"<id of the secret>","ms":300000}`
- **WHEN** 100 seconds pass on the test clock, the connection is lost, and the new connection gets `ready` with `"version":2`
- **THEN** on that `ready` it sends a text that parses as `admit` for the same id with `ms` 200000
- **WHEN** phone B pairs with that secret
- **THEN** it sends a text that parses as `admit` for the same id with `ms` 0, and the saved awaiting record of B has `relay_id` equal to that id
- **WHEN** main sends `revoke` for B
- **THEN** the outputs of that step hold a text that parses as `{"type":"drop","phone":"<id of the secret>"}`, before the `Close` of the connection
- **WHEN** the connection that the revoke opened gets `ready` with `"version":2`, still 100 seconds after `create_pairing`, so before the secret's 300 seconds pass
- **THEN** it sends no `admit`, because the secret was used
- **WHEN** a new bridge starts from saved phones whose paired phone P has no `relay_id`, gets `ready` with `"version":2`, and main sends `revoke` for P
- **THEN** it sends no `drop`, and its saved phones have P revoked
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge the_admit_follows_the_pairing_code_and_revoke_drops_the_saved_relay_id`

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

### Requirement: The bridge keeps the phone's push token, sends pushes for it, and forgets it on revoke

The bridge SHALL save a valid `push_registration` token in the sending phone's record as `push_token`, and SHALL NOT pass the message to main. On the input `push` (thread, title, body), when the confirmed phone has a token, it SHALL send the relay a `push` with the token, the thread, `sealed` (title and body sealed for that phone and thread) and the latest `badge` count, if any. The `push` SHALL hold no readable title or body. Revoke SHALL delete the record and its token.

#### Scenario: A confirmed phone's token is saved and pushed, and revoke forgets it

- **WHEN** a phone with key B pairs and, while it waits for confirmation, sends `push_registration` with token T1, main sends `badge` with count 2, and main sends `push` for thread `w1:s1` with the title "Fix login" and the body "Approve the design?"
- **THEN** the bridge sends no `push` text to the relay, and the saved phones hold T1 as the awaiting record's `push_token`
- **WHEN** the user confirms the phone and main sends the same `push` again
- **THEN** the bridge sends the relay exactly one `push` text, whose keys are exactly `type` (`push`), `token` (T1), `thread` (`w1:s1`), `sealed` and `badge` (2)
- **AND** `sealed` opens with key B for the thread `w1:s1` to the title "Fix login" and the body "Approve the design?", and the text contains neither "Fix login" nor "Approve the design?"
- **WHEN** the phone sends `push_registration` with the token `not-hex`, then with token T2, and main sends `push` for thread `w2:s2` with the title "Fix login" and the body "Approve the design?"
- **THEN** the bridge sends one `push` text with `token` T2 and `thread` `w2:s2` whose `sealed` opens with key B for the thread `w2:s2`, and no output of the bridge is a `received` message holding `push_registration`
- **WHEN** the user revokes the phone and main sends `push` for thread `w2:s2`
- **THEN** the last saved phones hold no phone record and neither T1 nor T2, and the bridge sends no `push` text after the revoke
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_confirmed_phones_token_is_saved_and_pushed_and_revoke_forgets_it`

<<<<<<< HEAD
### Requirement: The bridge seals a push's quick answer, or leaves it out when the sealed value would be too long

The input `push` SHALL take an optional `quick`: the owner thread, the request id and the options. The bridge SHALL seal `quick` into the notice with the title and body. When the sealed value would then be longer than 3000 characters, it SHALL seal the notice without `quick`. The `push` text to the relay SHALL keep exactly the keys `type`, `token`, `thread` and `sealed`, with no readable part of `quick`.

#### Scenario: A push's quick answer is sealed, and a too long one is left out

- **WHEN** a phone with key B pairs, sends `push_registration` with token T, the user confirms it, and main sends `push` for thread `w1:f` with the title "Fix login", the body "PR #21 is ready. Merge it?" and `quick` with thread `w1:l`, card `r1` and the options "Merge and archive", "Merge, keep open" and "Not yet"
- **THEN** the bridge sends the relay exactly one `push` text, whose keys are exactly `type`, `token`, `thread` and `sealed`, with `thread` `w1:f`
- **AND** the text contains none of "Fix login", "Merge it?", "Merge and archive", "Not yet", `r1` and `w1:l`
- **AND** `sealed` opens with key B for the thread `w1:f` to a notice with that title, that body and that `quick`
- **WHEN** main sends the same `push`, but with three options of 300 characters each
- **THEN** the bridge sends one `push` text whose `sealed` has at most 3000 characters and opens with key B for the thread `w1:f` to a notice with the title "Fix login", the body "PR #21 is ready. Merge it?" and no `quick`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_pushs_quick_answer_is_sealed_and_a_too_long_one_is_left_out`
=======
### Requirement: The bridge sends one silent update, shortly after the phone gets out of date

The bridge SHALL keep the latest `badge` count, its unsent `done` ids, and the token and badge of the last relay `push` or `badge` text; `ready` SHALL forget the last. A `push` for a thread SHALL drop that thread from the unsent ids. With a token while authenticated, when the count differs from the last sent or unsent ids exist, the bridge SHALL start a 1000 ms timer, and when it fires and this still holds, send one `badge` text with the count and at most 20 sorted ids.

#### Scenario: A badge text goes out only when the phone is still out of date after a short delay

- **WHEN** a confirmed phone with token T1 is paired, the relay connection is authenticated, and main sends `badge` 2 done `[]`
- **THEN** the bridge sends no `badge` text and starts a timer of 1000 ms, and when that timer fires it sends `{"type":"badge","token":T1,"badge":2}`
- **WHEN** main sends `badge` 2 done `[]`
- **THEN** the bridge starts no timer and sends no `badge` text
- **WHEN** main sends `badge` 3 done `[]` and, before the timer fires, `push` for thread `w1:s1`
- **THEN** the `push` text carries `badge` 3, and when the timer fires the bridge sends no `badge` text
- **WHEN** main sends `badge` 2 done `["w1:s1"]` and, before the timer fires, `push` for thread `w1:s2`
- **THEN** the `push` text carries `badge` 2, and when the timer fires the bridge sends `{"type":"badge","token":T1,"badge":2,"done":["w1:s1"]}`
- **WHEN** main sends `badge` 1 done `["w1:s2"]`, then `badge` 2 done `[]`, and, before the timer fires, `push` for thread `w1:s2`
- **THEN** the `push` text carries `badge` 2, and when the timer fires the bridge sends no `badge` text
- **WHEN** the relay connection drops, main sends `badge` 2 done `["w1:s3"]` and then `badge` 2 done `["w1:s4"]`, the bridge connects again and gets `ready`, and the badge timer fires
- **THEN** the bridge starts no badge timer and sends no `badge` text before `ready`, and sends exactly one `{"type":"badge","token":T1,"badge":2,"done":["w1:s3","w1:s4"]}` after it
- **WHEN** the relay connection drops and comes back with `ready` while main sends nothing, and the badge timer fires
- **THEN** the bridge sends exactly one `{"type":"badge","token":T1,"badge":2}`
- **WHEN** main sends `badge` 0 with 25 done ids `w9:00` to `w9:24`, and two badge timers fire one after the other
- **THEN** the first text carries `badge` 0 and the ids `w9:00` to `w9:19`, and the second carries `badge` 0 and the ids `w9:20` to `w9:24`
- **WHEN** the phone sends `push_registration` with token T2 and the badge timer fires
- **THEN** the bridge sends exactly one `{"type":"badge","token":T2,"badge":0}`
- **WHEN** the user revokes the phone and main sends `badge` 4 done `["w1:s5"]`
- **THEN** the bridge starts no badge timer and sends no `badge` text
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_badge_text_goes_out_only_when_the_phone_is_still_out_of_date_after_a_short_delay`
>>>>>>> origin/jk
