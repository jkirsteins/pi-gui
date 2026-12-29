# Remote access threat model

Phone access lets a paired phone drive pi-gui threads, and a prompt can run code on the Mac. This document lists who may attack the remote link, what stops them, and what is left. Protocol details are in `crates/pi-remote-protocol/README.md` and `apps/relay/README.md`.

Each mitigation names the tests behind it. A cargo test checks that every named test exists: `node scripts/check-cargo-test.mjs pi-remote-protocol threat_model the_threat_model_links_every_mitigation_to_an_existing_test`. The check proves that a test exists. A reviewer judges whether it fits.

## Relay operator

Who: whoever runs the relay, or someone who broke into it. It can read, drop, delay, replay, reorder and change every byte, and open its own connections to any room.

### Mitigations

- The relay cannot read frames: a party without the session keys cannot decrypt them. Test: `crates/pi-remote-protocol/tests/frames.rs` `wrongly_keyed_frames_and_replies_are_refused`.
- A changed, replayed or reordered frame is refused and ends the session. Test: `crates/pi-remote-protocol/tests/frames.rs` `tampered_frame_is_refused_and_closes_the_session`. Test: `crates/pi-remote-protocol/tests/frames.rs` `replayed_and_reordered_frames_are_refused`.
- The relay cannot pose as the desktop: a reply made with another desktop key fails. Test: `crates/pi-remote-protocol/tests/frames.rs` `wrongly_keyed_frames_and_replies_are_refused`.
- The relay cannot pose as the phone: the desktop refuses unknown, revoked and forged keys. Test: `crates/pi-remote-protocol/tests/pairing.rs` `unknown_or_revoked_device_is_refused`. Test: `crates/pi-remote-protocol/tests/keys.rs` `forged_phone_keys_are_refused`.
- A replayed first handshake message does not count as a connected phone. Test: `crates/pi-remote-node/tests/bridge.rs` `a_replayed_handshake_does_not_count_as_a_connected_phone`.
- A replayed pairing message is refused, because its secret is used up. Test: `crates/pi-remote-protocol/tests/pairing.rs` `pairing_secret_is_refused_after_one_use_or_expiry`.
- The relay cannot change the version ranges to force an older version. Test: `crates/pi-remote-protocol/tests/versions.rs` `a_relay_cannot_change_the_version_ranges`.
- A push that the relay sends to APNs has fixed visible text, the thread id and, when the desktop sealed one, a notice sealed to the phone's key. The relay stores and logs no token, thread or notice. Test: `apps/relay/test/push.test.mjs` `a desktop push reaches apns as a signed request with generic text and nothing is stored or logged`.
- The relay sees a notice only sealed: the desktop seals the title and body to the phone's key, the push text holds neither in plain text, and the phone's key opens it. Test: `crates/pi-remote-node/tests/bridge.rs` `a_confirmed_phones_token_is_saved_and_pushed_and_revoke_forgets_it`.
- The relay stores only the App Attest key of the room's last attested phone. Test: `apps/relay/test/relay.test.mjs` `the relay stores only the last attested phone's key and drop deletes it`.

### Residual risks

- The relay sees metadata: IP addresses, connection times, room and phone ids, frame sizes and timing (see "What the relay can see" in the protocol README).
- Handshake replies differ in length, so the relay can tell accepted, refused and incompatible apart. This is TASK-374.
- The relay can drop or delay all traffic.
- The first handshake message has no forward secrecy against a later theft of the desktop private key.

## Network attacker

Who: anyone on the internet or on the network path, who may know the relay URL and a room id. The hosted relay uses TLS (`wss://`).

### Mitigations

- Only the holder of a room's desktop relay key joins as its desktop. Test: `apps/relay/test/relay.test.mjs` `a desktop that cannot sign for the room is closed with auth failed`.
- A phone must prove itself with App Attest before the relay forwards anything. Test: `apps/relay/test/relay.test.mjs` `missing, invalid, replayed and unpaired proofs are refused with their own reasons`. Test: `apps/relay/test/relay.test.mjs` `a room forwards nothing until a phone has proven itself`.
- A production relay refuses the development proof. Test: `apps/relay/test/relay.test.mjs` `only a development relay accepts the development proof and a test root`.
- Another phone cannot take the room from the paired phone. Test: `apps/relay/test/relay.test.mjs` `the same phone replaces its socket and another phone is refused`.
- Frames never cross rooms, also with 100 busy rooms. Test: `apps/relay/test/relay.test.mjs` `frames pass between the room's desktop and phone only`. Test: `apps/relay/test/load.test.mjs` `100 rooms in parallel keep their frames apart and the frame size and rate limits hold`.
- A flood is cut off: too large frames and too many messages close the sender, also with 100 busy rooms. Test: `apps/relay/test/relay.test.mjs` `frames over the size limit are refused with frame too large`. Test: `apps/relay/test/relay.test.mjs` `a client over the message rate is refused with rate limited`. Test: `apps/relay/test/load.test.mjs` `100 rooms in parallel keep their frames apart and the frame size and rate limits hold`.
- A reconnect does not refill a phone's rate bucket. Test: `apps/relay/test/relay.test.mjs` `the message rate counts per attested device across reconnects`.
- A room can send at most 10 pushes at once. Test: `apps/relay/test/push.test.mjs` `the eleventh push of a room is refused and another room still pushes`.
- Bytes changed on the path are refused. Test: `crates/pi-remote-protocol/tests/frames.rs` `tampered_frame_is_refused_and_closes_the_session`.

### Residual risks

- Someone can block the network.
- TLS ends at Cloudflare's edge. Beyond it, only the Noise layer protects content.
- The rate buckets live in memory and refill when a room's Durable Object sleeps.

## Stolen phone

Who: someone who holds the user's phone.

### Mitigations

- Revoke on the desktop cuts the phone off at once and for good. Test: `crates/pi-remote-node/tests/bridge.rs` `a_revoked_phone_is_cut_off_and_refused`. Test: `apps/relay/test/relay.test.mjs` `drop closes only the matching phone and deletes its key`.
- A revoked key stays refused, even with a new valid pairing secret. Test: `crates/pi-remote-protocol/tests/pairing.rs` `unknown_or_revoked_device_is_refused`.
- A revoked phone deletes its saved credentials and stops retrying. Test: `crates/pi-remote-core/tests/pairing.rs` `ending_answers_stop_retrying`.
- Credentials copied off the phone do not work elsewhere: the relay needs an assertion by the App Attest key, which stays in the phone's Secure Enclave. Test: `apps/relay/test/relay.test.mjs` `missing, invalid, replayed and unpaired proofs are refused with their own reasons`.
- The redirect of an MCP sign-in, which holds an authorization code, is not in the debug text of a message. Test: `crates/pi-remote-protocol/tests/mcp_waits.rs` `the_debug_text_of_a_message_hides_the_redirect`.

### Residual risks

- A notification can show a thread's title and question on the lock screen. The notification extension opens the sealed notice with the stored pairing and replaces the generic text. What a locked phone shows follows the iOS notification preview setting. When the notice does not open, the notification shows only the generic text. No automated test checks what the lock screen shows.
- Anyone who can unlock the phone can drive the desktop until the user revokes it, because the app has no lock of its own.
- The keys are stored in the Keychain with `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly` (`apps/ios/Pi/Shell/Keychain.swift`). No automated test checks this.
- The phone keeps showing its last view while offline.
- Images that the desktop sends are temporary files on the phone. The folder is not in backups, the thread's images go when the thread closes, and the folder is emptied when the app starts. Test: `apps/ios/PiUITests/ImageFilesTests.swift`.
- A paired phone can sign the desktop in to an MCP account of its choice, because it sends the address the sign-in page redirected to. The desktop delivers a redirect only to the running sign-in's own loopback address, and desktop unit tests check this (`apps/desktop/tests/unit/mcp-phone-sign-in.spec.ts`).

## Leaked pairing QR code

Who: someone who sees or photographs the pairing QR code.

### Mitigations

- The secret works once and for 5 minutes. Test: `crates/pi-remote-protocol/tests/pairing.rs` `pairing_secret_is_refused_after_one_use_or_expiry`. Test: `crates/pi-remote-node/tests/bridge.rs` `a_phone_pairs_and_later_reconnects_from_the_reported_registry`.
- Closing the QR panel cancels the secret and the relay admit. Test: `crates/pi-remote-node/tests/bridge.rs` `a_cancelled_pairing_code_is_refused_and_its_admit_ends`.
- A restarted desktop drops every open secret. Test: `crates/pi-remote-node/tests/bridge.rs` `a_new_bridge_drops_pending_pairing_secrets`.
- A new phone gets no access until the user allows it on the desktop. Test: `crates/pi-remote-node/tests/bridge.rs` `a_new_phone_is_held_until_it_is_confirmed`.
- The relay takes a new phone only while the desktop admits its id, and only with a valid attestation. Test: `apps/relay/test/relay.test.mjs` `bad or unadmitted attestations are refused with attestation invalid or not admitted`. Test: `apps/relay/test/relay.test.mjs` `an admit ends when its time passes or when the desktop admits with ms 0`.

### Residual risks

- Someone who scans first within the 5 minutes reaches the "allow this phone" prompt, and the user must decline it.
- The prompt shows a name that the phone chooses.
- The code also holds the desktop public key and the room id. They stay the same after the secret is used, but they do not let anyone in.
