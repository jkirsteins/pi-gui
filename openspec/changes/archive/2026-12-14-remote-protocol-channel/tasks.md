# Tasks

All paths are relative to the repository root. Read `design.md` first; it explains every choice below. Write each scenario's test first, see it fail, then implement. Commit and push after each group whose scenarios pass.

## 1. Check script and crate skeleton

- [x] 1.1 Add `scripts/check-cargo-test.mjs` as described in design.md Decision 9. Arguments: `<package> <test target> <test name>`, all required, usage message and exit 2 when one is missing. Build `PATH` like `scripts/check-rust.mjs`. Run `cargo test --locked -p <package> --test <target> -- --exact <name>` with `spawnSync`, `encoding: "utf8"`. Exit 0 and print `ok: <name>` only when the status is 0 and stdout contains `test result: ok. 1 passed;`. Otherwise write cargo's stdout and stderr to stderr, plus `No test named "<name>" ran in <package> --test <target>.` when the status was 0, and exit 1. Verify: it passes Prettier and ESLint (`pnpm exec prettier --check scripts/check-cargo-test.mjs`, `pnpm exec eslint scripts/check-cargo-test.mjs`).
- [x] 1.2 Set up `crates/pi-remote-protocol/Cargo.toml`. Dependencies: `snow = { version = "=0.10.3", default-features = false, features = ["std", "default-resolver", "use-chacha20poly1305", "use-blake2", "use-curve25519"] }`, `rand_chacha = "0.9"`, `rand_core = "0.9"`, `serde = { version = "1", features = ["derive"] }`, `serde_json = "1"`, `data-encoding = "2"`, `typeshare = "=1.0.5"`, `subtle = "2.4"`. Dev dependencies: `typeshare-core = "=1.13.4"`, `qrcode = { version = "0.14", default-features = false }`. Replace `src/lib.rs` with the modules `envelope`, `keys`, `payload`, `registry`, `handshake`, `session` and a private `rng`, and re-export their public items at the crate root. Delete `PROTOCOL_VERSION` and its test; add `pub const SUPPORTED_VERSIONS: VersionRange = VersionRange { min: 1, max: 1 };`. Verify: `cargo tree -p pi-remote-protocol -e normal | grep -c getrandom` prints 0.

## 2. Envelope and generated types

- [x] 2.1 Write `tests/generated.rs` with the test `generated_types_match_the_rust_envelope`, following design.md Decision 8 and spike C: read `src/envelope.rs` (path from `env!("CARGO_MANIFEST_DIR")`), call `typeshare_core::parser::parse` with `ParseContext::default()` and a `ParseFileContext` (from `typeshare_core::context`) with crate name `pi_remote_protocol`, run `typeshare_core::reconcile::reconcile_aliases`, assert `errors` is empty, then generate with `TypeScript { no_version_header: true, ..Default::default() }` and `Swift { no_version_header: true, prefix: String::new(), ..Default::default() }`. When `PI_REMOTE_UPDATE_GENERATED=1`, write `generated/pi-remote-protocol.ts` and `generated/PiRemoteProtocol.swift` first. Assert each committed file equals the output, with a message naming the stale file and the update command. Also assert the TypeScript output contains `export interface Hello`, `export type HelloReply`, `export type Message` and each of `"presence"`, `"state_snapshot"`, `"state_change"`, `"command"`, `"command_result"` and `"push_registration"`.
- [x] 2.2 Write `src/envelope.rs`, every item with `#[typeshare]` and `#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]`, no `deny_unknown_fields`: `pub struct VersionRange { pub min: u16, pub max: u16 }` (also `Copy`); `pub struct Hello { pub versions: VersionRange, #[serde(default, skip_serializing_if = "Option::is_none")] pub pairing_secret: Option<String> }`; `pub enum HelloReply { Accepted { version: u16 }, Incompatible { versions: VersionRange }, Refused }`; `pub enum Message { Presence { online: bool }, StateSnapshot { seq: u32 }, StateChange { seq: u32 }, Command { id: String }, CommandResult { id: String, ok: bool }, PushRegistration { token: String } }`. Both enums use `#[serde(tag = "type", content = "content", rename_all = "snake_case")]`. Give each type a one-line doc comment. Generate the files with `PI_REMOTE_UPDATE_GENERATED=1`.
- [x] 2.3 Add `/crates/pi-remote-protocol/generated/` to `.prettierignore` (under the generated-output comment) and `"crates/pi-remote-protocol/generated/**"` to the `ignores` list in `eslint.config.mjs`, next to the crux spike entry. Verify: `node scripts/check-cargo-test.mjs pi-remote-protocol generated generated_types_match_the_rust_envelope` passes, and fails after appending a line to the committed TypeScript file (then restore it). Also run `node scripts/check-cargo-test.mjs pi-remote-protocol generated no_such_test` and confirm it exits 1 with the "No test named" message; note both results in the pull request.

## 3. Keys and pairing payload

- [x] 3.1 Write `src/keys.rs`. `pub struct PublicKey(pub [u8; 32])` with `Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash` and hand-written `Serialize`/`Deserialize` as an unpadded base64url string (`data_encoding::BASE64URL_NOPAD`). `pub struct PairingSecret(pub [u8; 16])` with the same derives and the same serde form. `pub struct StaticKeypair { pub public: PublicKey, private: [u8; 32] }` with `Clone`, a `Debug` that does not print the private key, `pub fn from_private(private: [u8; 32]) -> Self` (computes the public key with snow's Curve25519 `Dh` from `DefaultResolver.resolve_dh(&DHChoice::Curve25519)`, `set`, `pubkey`) and `pub fn private_bytes(&self) -> [u8; 32]`.
- [x] 3.2 Write `src/rng.rs`: a `SeedResolver([u8; 32])` implementing `snow::resolvers::CryptoResolver`, whose `resolve_rng` returns a `snow::types::Random` over `rand_chacha::ChaCha20Rng::from_seed(seed)` and whose other methods delegate to `DefaultResolver`, as in spike A. Add `pub(crate) fn builder(seed: [u8; 32]) -> snow::Builder<'static>` that uses `Builder::with_resolver` with `NOISE_PARAMS = "Noise_IK_25519_ChaChaPoly_BLAKE2s"` and the prologue `b"pi-remote-protocol"`.
- [x] 3.3 Write `tests/payload.rs` with the test `pairing_payload_round_trips_and_fits_in_a_qr_code`: build the two payloads of the scenario (keys and secrets from fixed bytes), encode, decode, assert equal, and assert `qrcode::QrCode::with_error_correction_level(text.as_bytes(), qrcode::EcLevel::M)` gives `Version::Normal(v)` with `v <= 8` and `v <= 14`. Also assert the text starts with `PIR:` and every character is in `0-9A-Z $%*+-./:`.
- [x] 3.4 Write `src/payload.rs` per design.md Decision 6: `pub struct PairingPayload { pub relay_url: String, pub room_id: String, pub desktop_key: PublicKey, pub secret: PairingSecret }` (`Debug, Clone, PartialEq, Eq`), `pub fn encode(&self) -> Result<String, PayloadError>` (checks the URL length 1 to 200 bytes and the room id rule) and `pub fn decode(text: &str) -> Result<PairingPayload, PayloadError>`, with `pub enum PayloadError { InvalidRelayUrl, InvalidRoomId, Malformed }` (`Debug, Clone, Copy, PartialEq, Eq`). Base32 is `data_encoding::BASE32_NOPAD`. Verify: `node scripts/check-cargo-test.mjs pi-remote-protocol payload pairing_payload_round_trips_and_fits_in_a_qr_code` passes.

## 4. Registry, handshake and session

- [x] 4.1 Write `src/registry.rs` per design.md Decision 7: `pub struct DeviceRegistry { known: BTreeSet<PublicKey>, revoked: BTreeSet<PublicKey>, pairings: Vec<PendingPairing> }` and `struct PendingPairing { secret: PairingSecret, expires_at_ms: u64 }`, both `Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize`. Public methods: `new()`, `add_pairing(&mut self, secret: PairingSecret, expires_at_ms: u64)`, `revoke(&mut self, key: &PublicKey)` (remove from known, insert into revoked), `is_known(&self, key: &PublicKey) -> bool`, `is_revoked(&self, key: &PublicKey) -> bool`. Crate-private: `drop_expired(&mut self, now_ms: u64)` (keeps entries with `now_ms < expires_at_ms`), `take_pairing(&mut self, secret: &PairingSecret) -> bool` (removes and returns true when present) and `add_known(&mut self, key: PublicKey)`. `take_pairing` compares secrets with `subtle::ConstantTimeEq` on the 16 bytes, so the time taken does not show how many bytes matched.
- [x] 4.2 Write `src/session.rs`: `pub struct Session { transport: snow::TransportState, version: u16, closed: bool }` with a hand-written `Debug` that prints only `version` and `closed`. `pub fn version(&self) -> u16`. `pub fn encrypt(&mut self, message: &Message) -> Result<Vec<u8>, FrameError>`: `Closed` when closed, `TooLarge` when the JSON is over 65519 bytes (session stays open), else the Noise message. `pub fn decrypt(&mut self, frame: &[u8]) -> Result<Message, FrameError>`: `Closed` when closed; when snow fails or the plaintext is not a valid `Message`, set `closed = true` and return `Refused`. `pub enum FrameError { Refused, Closed, TooLarge }` with `Debug, Clone, Copy, PartialEq, Eq`.
- [x] 4.3 Write `src/handshake.rs` per design.md Decision 3. Types (all `Debug`; the error types also `Clone, PartialEq, Eq`): `pub struct Incompatible { pub local: VersionRange, pub remote: VersionRange }`; `pub enum Refusal { Handshake, Incompatible(Incompatible), UnknownDevice(PublicKey), RevokedDevice(PublicKey), InvalidPairingSecret(PublicKey) }`; `pub struct Accepted { pub session: Session, pub device: PublicKey, pub paired: bool }`; `pub struct Response { pub reply: Option<Vec<u8>>, pub outcome: Result<Accepted, Refusal> }`; `pub enum InitiatorError { Handshake, Incompatible(Incompatible), Refused }`; `pub struct Initiator { state: snow::HandshakeState, versions: VersionRange }`. Functions: `pub fn initiate(keypair: &StaticKeypair, desktop: &PublicKey, versions: VersionRange, pairing_secret: Option<&PairingSecret>, seed: [u8; 32]) -> (Initiator, Vec<u8>)`; `impl Initiator { pub fn finish(self, reply: &[u8]) -> Result<Session, InitiatorError> }` (a reply that fails Noise, is not a valid `HelloReply`, or names a version outside `versions` is `Handshake`; `Incompatible { versions }` becomes `Incompatible { local: versions, remote: versions_from_reply }`); `pub fn respond(keypair: &StaticKeypair, versions: VersionRange, registry: &mut DeviceRegistry, now_ms: u64, seed: [u8; 32], first: &[u8]) -> Response`, which calls `drop_expired` and then follows the five steps of Decision 3 in order. The highest common version is `min(local.max, remote.max)` when `max(local.min, remote.min) <= min(local.max, remote.max)`. snow calls that cannot fail with valid 32-byte keys and payloads under 65535 bytes use `expect` with a message that says so.
- [x] 4.4 Write `tests/pairing.rs` with `first_pairing_opens_a_session_and_reports_the_new_device`, `paired_phone_reconnects_without_the_secret`, `pairing_secret_is_refused_after_one_use_or_expiry` and `unknown_or_revoked_device_is_refused`, exactly as their scenarios say. Use fixed seeds and times (for example `now_ms = 1_000`, expiry `61_000`). For "byte-identical", run the whole pairing twice from fresh registries with the same inputs and compare both frames. For the JSON round trip use `serde_json::to_string` and `serde_json::from_str` on the registry and assert the loaded registry equals the saved one. Each refusal asserts the desktop's `Refusal` variant with the phone's key, that `reply` is `Some`, that the phone's `finish` returns `Err(InitiatorError::Refused)`, and the registry's state afterwards.
- [x] 4.5 Write `tests/versions.rs` with `overlapping_ranges_agree_on_the_highest_common_version` and `disjoint_ranges_give_incompatible_version_naming_both_ranges`, exactly as their scenarios say. In the first test, assert `SUPPORTED_VERSIONS == VersionRange { min: 1, max: 1 }`, then run a full pairing where both `initiate` and `respond` get `SUPPORTED_VERSIONS` and assert both sessions report version 1. For "can still be used afterwards", pair the same phone with the same secret using an overlapping range and assert it succeeds.
- [x] 4.6 Write `tests/frames.rs` with `tampered_frame_is_refused_and_closes_the_session`, `replayed_and_reordered_frames_are_refused` and `wrongly_keyed_frames_and_replies_are_refused`, exactly as their scenarios say. For the wrong reply, follow spike A: a phone `initiate`s towards the real desktop key; the same phone keys `initiate` towards a second desktop key pair, that second desktop `respond`s (with the phone known in its registry), and its reply is passed to the first initiator's `finish`, which must return `Err(InitiatorError::Handshake)`. For the wrong first message, pass a first message made for the second desktop to the real desktop's `respond` and assert `reply == None`, `outcome == Err(Refusal::Handshake)` and an unchanged registry.
- [x] 4.7 Verify: each of the nine checks in `specs/remote-protocol/spec.md` for the files `pairing`, `versions` and `frames` passes with `node scripts/check-cargo-test.mjs ...`.

## 5. README and docs

- [x] 5.1 Write `tests/readme.rs` with `readme_documents_the_protocol_and_threat_model`: read `README.md` from `CARGO_MANIFEST_DIR`, and for each of the four headings assert the line exists and that a non-empty, non-heading line follows before the next heading.
- [x] 5.2 Write `crates/pi-remote-protocol/README.md` in simplified technical English. `## Protocol` covers: the sans-IO API and what callers pass in (fresh 32-byte random seed per handshake, private key bytes, time in milliseconds), the pairing payload format, the IK handshake and its `Hello` and `HelloReply` payloads, the desktop's check order, version negotiation, frames and the close-on-refusal rule, the JSON envelope and how it grows (design.md Decision 5), the 65519-byte limit, and how to regenerate the types (`PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`). `## Threat model` covers the attackers and their limits from design.md Risks. `### What the relay can see`: IP addresses, connection times, the room id, which side a socket is, frame sizes and timing, and the cleartext ephemeral key of each handshake; it can drop, delay, replay or reorder frames. `### What the relay cannot see`: any message content, the pairing secret, the version ranges, the phone's static key, and it cannot forge, change or replay a frame without the receiver refusing it or impersonate either side. Verify: `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_documents_the_protocol_and_threat_model` passes, and `pnpm exec prettier --check crates/pi-remote-protocol/README.md` passes.
- [x] 5.3 In `docs/remote-architecture.md`, change the `crates/pi-remote-protocol/` row of the layout table to "Wire types, Noise handshake, framing, version negotiation. See its README." Run `pnpm exec prettier --write docs/remote-architecture.md`. Verify: `node --test scripts/remote-architecture-doc.test.mjs` passes.

## 6. Whole-repository checks

- [x] 6.1 Verify: `pnpm check:rust` passes, `pnpm exec prettier --check .` passes and `pnpm lint` reports nothing in files this change touched.

## Review fix round 1

All five BLOCKING findings were reproduced against the PR head (b82af437) in a scratch copy of the crate under `/tmp/pr-review1/`. The fixes below were tried there: every existing scenario test still passes and `cargo clippy --all-targets -- -D warnings` is clean. No scenario text and no `Verified by` command changes. The new tests are regression tests outside the scenarios, and `pnpm check:rust` runs them. design.md section "Review fix round 1" explains the decisions.

- [x] R1.1 Refuse remote keys that are not a canonical point in the prime-order subgroup (findings 1 and 2, rule 4: security). This covers a low-order key, which proves no private key, and three twin encodings of one identity: the key with bit 255 set, the value plus p for small values, and the key plus a small-order point.
  - In `crates/pi-remote-protocol/Cargo.toml` add `curve25519-dalek = { version = "5.1", default-features = false }` to `[dependencies]`. It is already in `Cargo.lock` at 5.1.0 through snow. Run `cargo build -p pi-remote-protocol` once without `--locked` so `Cargo.lock` lists the new edge, and commit `Cargo.lock`. `cargo tree -p pi-remote-protocol -e normal | grep -c getrandom` must still print 0.
  - In `src/keys.rs` add `const FIELD_PRIME: [u8; 32]`, which is 2^255 - 19 in little endian: byte 0 is `0xed`, bytes 1 to 30 are `0xff` and byte 31 is `0x7f`. Then add `pub(crate) fn is_valid_public_key(bytes: &[u8]) -> bool`. It returns false unless `bytes` has exactly 32 bytes. Next it checks that the value is below `FIELD_PRIME`: compare from byte 31 down to byte 0, and at the first byte that differs require the key byte to be the smaller one; if no byte differs, the value equals p and is invalid. Finally it returns `MontgomeryPoint(bytes).to_edwards(0).is_some_and(|p| p.is_torsion_free())` (`curve25519_dalek::montgomery::MontgomeryPoint`). Give it the doc comment `/// True for the canonical encoding of a point in the prime-order subgroup, the only keys an honest peer sends.`
  - In `src/rng.rs` add `struct CheckedDh(Box<dyn Dh>)`, which implements `snow::types::Dh`. Every method calls the inner one, except `dh(&self, pubkey, out)`. That method first returns `Err(snow::Error::Dh)` unless `pubkey.get(..32).is_some_and(crate::keys::is_valid_public_key)`. snow passes a 56-byte buffer whose first 32 bytes are the key, so do not check the whole slice. `SeedResolver::resolve_dh` returns `DefaultResolver.resolve_dh(choice).map(|dh| Box::new(CheckedDh(dh)) as Box<dyn Dh>)`. snow passes the `Dh` error on, so a bad remote key in `respond` makes `read_message` fail. `respond` then returns `reply: None` and `Refusal::Handshake`, and the registry stays unchanged. This needs no code change in `respond`.
  - In `src/handshake.rs` change `initiate` to return `Result<(Initiator, Vec<u8>), InitiatorError>`. Replace its two `expect` calls (on the builder chain and on `write_message`) with `.map_err(|_| InitiatorError::Handshake)?`, and return `Ok((Initiator { state, versions }, out))`. A desktop key that fails the check now returns `Err(InitiatorError::Handshake)` instead of panicking. Update every call of `initiate` in `tests/` with `.expect("initiate")`. This is a test fix: no scenario changes.
  - Unit test: add `#[cfg(test)] mod tests` to `src/keys.rs` with `only_canonical_prime_order_keys_are_valid`. It asserts true for `StaticKeypair::from_private([7; 32]).public.0`. It asserts false for `[0; 32]`, for that key with `bytes[31] |= 0x80`, for `torsion_twin` of that key (helper below) and for `FIELD_PRIME` itself. Before the fix the test does not build, because the function does not exist.
  - Add `tests/common/forged.rs` (`pub mod forged;` in `tests/common/mod.rs`), copied from the spike:
    - `pub fn torsion_twin(key: [u8; 32]) -> [u8; 32]`: convert the key to Edwards with `MontgomeryPoint(key).to_edwards(0).unwrap()` and add the order-2 point. That point is `CompressedEdwardsY(y).decompress().unwrap()` for `y`: byte 0 is `0xec`, bytes 1 to 30 are `0xff` and byte 31 is `0x7f`. Return `.to_montgomery().to_bytes()` of the sum.
    - `pub fn forged_first(private: [u8; 32], forged_public: [u8; 32], zero_static_dh: bool, desktop: &PublicKey, secret: Option<&PairingSecret>, seed: u8) -> Vec<u8>` builds a first message whose static key field is `forged_public`. It uses `snow::Builder::with_resolver("Noise_IK_25519_ChaChaPoly_BLAKE2s".parse().unwrap(), Box::new(ForgedResolver { forged_public, zero_static_dh, seed }))` with `local_private_key(&private)`, `remote_public_key(&desktop.0)`, `prologue(b"pi-remote-protocol")` and `build_initiator()`. It writes the JSON of `Hello { versions: SUPPORTED_VERSIONS, pairing_secret: secret.map(|s| data_encoding::BASE64URL_NOPAD.encode(&s.0)) }` with `write_message` and returns the bytes.
    - `ForgedResolver` gives `resolve_rng` a random source that fills every byte with `seed`. `resolve_hash` and `resolve_cipher` call `DefaultResolver`. `resolve_dh` returns `ForgedDh { inner: DefaultResolver.resolve_dh(c)?, forged: false, forged_public, zero_static_dh }`.
    - `ForgedDh` implements `snow::types::Dh` by calling `inner`, with three exceptions. `set` (snow calls it only for the static key) also sets `forged = true`. `generate` (the ephemeral key) sets `forged = false`. `pubkey` returns `&self.forged_public` when `forged`. `dh` fills `out[..32]` with zeros and returns `Ok(())` when `forged && zero_static_dh`, and otherwise calls `inner`.
  - Regression test: add `tests/keys.rs` with these two tests.
    - `forged_phone_keys_are_refused`. Set up a desktop `keypair(2)`, a phone `keypair(7)` and a registry. Case one, a low-order key: add secret 9, then call `respond` with `forged_first([0xAA; 32], [0; 32], true, ...)` presenting secret 9. Case two, twins: pair the phone with secret 10 through `common::pair`, revoke it and add secret 11. Then call `respond` once with `forged_first(phone.private_bytes(), twin, false, ...)` presenting secret 11, where `twin` is first the phone key with bit 255 set and then `torsion_twin(phone.public.0)`. Each case asserts `reply.is_none()`, `outcome` matches `Err(Refusal::Handshake)` and the registry equals its clone from before the call. Before the fix, case one returns `Accepted` with `paired: true` and device `[0; 32]`, and both twins return `Accepted` with `paired: true` (spike).
    - `initiate_refuses_an_invalid_desktop_key`. Call `initiate` towards `PublicKey([0; 32])`, towards the desktop key with bit 255 set and towards `torsion_twin` of the desktop key. Each must return `Err(InitiatorError::Handshake)`. Before the fix `initiate` returns no `Result`, and the zero key goes through.
  - Verify: `node scripts/check-cargo-test.mjs pi-remote-protocol keys forged_phone_keys_are_refused` and `node scripts/check-cargo-test.mjs pi-remote-protocol keys initiate_refuses_an_invalid_desktop_key` pass, and `cargo test -p pi-remote-protocol --lib only_canonical_prime_order_keys_are_valid` reports 1 passed.
- [x] R1.2 Make a pairing secret single use even when it was added twice (finding 3, rule 2: reachable trigger through `add_pairing`, breaks single use, a second device pairs).
  - In `src/registry.rs` replace the body of `take_pairing`. Record `let before = self.pairings.len();`, run `self.pairings.retain(|p| !bool::from(p.secret.0.ct_eq(&secret.0)));` and return `self.pairings.len() < before`. This removes every entry with that secret. It also covers a registry loaded from JSON that already holds duplicates, so `add_pairing` stays as it is.
  - Regression test: in `tests/pairing.rs` add `a_secret_added_twice_is_still_single_use`. Call `add_pairing(secret(9), 61_000)` twice and pair `keypair(7)` with secret 9 through `common::pair`, which adds the secret a third time. Then `initiate` from `keypair(8)` with secret 9 and pass the message to `respond`. Assert `Err(Refusal::InvalidPairingSecret(keypair(8).public))` and that `keypair(8)`'s key is not known. Before the fix the second device is accepted (spike).
  - Verify: `node scripts/check-cargo-test.mjs pi-remote-protocol pairing a_secret_added_twice_is_still_single_use` passes.
- [x] R1.3 Correct the replay claim in the README (finding 4, rule 4: the threat model told integrators something false). This changes documentation only.
  - In `crates/pi-remote-protocol/README.md`, `### Handshake`, add this paragraph after "A refused phone learns nothing beyond "refused".": "The first message can be replayed. A copy of a phone's earlier reconnect message is accepted again, and `respond` returns `Accepted` with a session. That session is useless to the attacker: only the real phone holds the ephemeral private key, so nobody else can read the reply or send a valid frame. A replayed pairing message is refused, because its secret is already used up. So `Accepted` does not prove that the phone is there now. The desktop has that proof only when the first frame from the phone decrypts with `Session::decrypt`. Treat the phone as connected only from that point."
  - In `### What the relay can see`, after "It can drop, delay, replay or reorder frames.", add the line "- It can replay a phone's first handshake message. The desktop then opens a session that nobody can use (see Handshake)."
  - In `### What the relay cannot see`, replace the last line with "- It cannot forge or change any frame, or replay or reorder a transport frame, without the receiver refusing it. It cannot impersonate either side."
  - Verify: `pnpm exec prettier --check crates/pi-remote-protocol/README.md` passes, and the README check of R1.4 passes.
- [x] R1.4 Make the README check ignore fenced code (finding 5, rule 3: the reviewer showed that an unclosed fence hides the threat model while the check passes).
  - In `tests/readme.rs` move the checks into `fn check_readme(readme: &str) -> Result<(), String>`. Walk the lines and toggle `in_fence` on each line whose trimmed start is three backticks. Keep only the lines outside fences, and drop the fence lines themselves. Return `Err("README.md has an unclosed code fence")` if `in_fence` is still true at the end. Then run the existing heading and text checks on the kept lines, returning `Err` with the existing messages instead of panicking. `readme_documents_the_protocol_and_threat_model` becomes `check_readme(&read_to_string(...)).unwrap()`.
  - Regression test: in the same file add `readme_check_ignores_headings_inside_code_fences`. Build a valid text with the four headings, each followed by one line of text, and assert `check_readme` returns `Ok`. Then make two copies. In the first, insert one opening fence line (three backticks followed by `text`) right before "## Threat model". In the second, insert that opening fence line before "## Threat model" and a closing fence line (three backticks only) right after it. Assert `check_readme` returns `Err` for both. Before the fix the first copy passes, as the reviewer showed. The spike showed the new check fails both copies.
  - Verify: `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_documents_the_protocol_and_threat_model` and `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_check_ignores_headings_inside_code_fences` pass.
- [x] R1.5 Commit the fixes with the updated `openspec/changes/remote-protocol-channel/tasks.md` and `design.md`, push, and run `pnpm check:rust`. Verify: it exits 0.

Refuted findings: none.

## Review fix round 2

The finding was reproduced at the PR head (9c63d9ab) in a scratch copy under `/tmp/pr-review2/`: with `~~~text` before `## Threat model` and `~~~` at the end, the README check passed. The fix below was tried there. It fails that case and five other ways to hide a heading. It passes the real README, and `cargo clippy --all-targets -- -D warnings` is clean. No scenario text and no `Verified by` command changes. design.md section "Review fix round 2" explains the decision.

- [x] R2.1 Check the README's headings with a real CommonMark parser instead of scanning lines (finding R2, rule 3: a tilde fence hides the threat model while the check passes).
  - In `crates/pi-remote-protocol/Cargo.toml` add `pulldown-cmark = { version = "0.13", default-features = false }` to `[dev-dependencies]`. The spike resolved 0.13.6. Run `cargo test -p pi-remote-protocol --test readme` once without `--locked` so `Cargo.lock` gets the new entries, and commit `Cargo.lock`. `cargo tree -p pi-remote-protocol -e normal | grep -c getrandom` must still print 0.
  - Replace `crates/pi-remote-protocol/tests/readme.rs` with exactly the file below, then run `cargo fmt`. The test names stay the same. The second test now covers every way to hide a heading that the spike tried.

````rust
use pulldown_cmark::{Event, HeadingLevel, Parser, Tag, TagEnd};

const HEADINGS: [(HeadingLevel, &str); 4] = [
    (HeadingLevel::H2, "Protocol"),
    (HeadingLevel::H2, "Threat model"),
    (HeadingLevel::H3, "What the relay can see"),
    (HeadingLevel::H3, "What the relay cannot see"),
];

/// Each heading of the README as Markdown renders it, with whether text follows it before the next heading.
fn sections(readme: &str) -> Vec<(HeadingLevel, String, bool)> {
    let mut sections: Vec<(HeadingLevel, String, bool)> = Vec::new();
    let mut in_heading = false;
    for event in Parser::new(readme) {
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                in_heading = true;
                sections.push((level, String::new(), false));
            }
            Event::End(TagEnd::Heading(_)) => in_heading = false,
            Event::Text(text) | Event::Code(text) => {
                if let Some(last) = sections.last_mut() {
                    if in_heading {
                        last.1.push_str(&text);
                    } else if !text.trim().is_empty() {
                        last.2 = true;
                    }
                }
            }
            _ => {}
        }
    }
    sections
}

fn check_readme(readme: &str) -> Result<(), String> {
    let sections = sections(readme);
    for (level, title) in HEADINGS {
        let (_, _, has_text) = sections
            .iter()
            .find(|(l, t, _)| *l == level && t == title)
            .ok_or_else(|| format!("missing heading {title}"))?;
        if !has_text {
            return Err(format!("no text under {title}"));
        }
    }
    Ok(())
}

#[test]
fn readme_documents_the_protocol_and_threat_model() {
    let readme = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/README.md"))
        .expect("README.md is readable");
    check_readme(&readme).unwrap();
}

#[test]
fn readme_check_ignores_headings_inside_code_fences() {
    let valid = "## Protocol\n\ntext\n\n## Threat model\n\ntext\n\n### What the relay can see\n\ntext\n\n### What the relay cannot see\n\ntext\n";
    assert_eq!(check_readme(valid), Ok(()));
    let hide = |before: &str, after: &str| {
        valid.replace(
            "## Threat model\n",
            &format!("{before}## Threat model\n{after}"),
        )
    };
    for (name, text) in [
        ("unclosed backtick fence", hide("```text\n", "")),
        ("closed backtick fence", hide("```text\n", "```\n")),
        (
            "tilde fence to the end",
            format!("{}~~~\n", hide("~~~text\n", "")),
        ),
        ("indented code block", hide("\n    ", "")),
        ("HTML comment", hide("<!--\n", "-->\n")),
        (
            "no text under a heading",
            valid.replace("can see\n\ntext\n", "can see\n"),
        ),
    ] {
        assert!(check_readme(&text).is_err(), "{name} was accepted");
    }
}
````

- Verify: `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_documents_the_protocol_and_threat_model` and `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_check_ignores_headings_inside_code_fences` pass. Then add `~~~text` before `## Threat model` and `~~~` at the end of a scratch copy of the README, outside the worktree, and check that the first test fails on it. One way: point a copy of the test at that file. Note the result in the pull request.
- [x] R2.2 Commit the fix with `Cargo.toml`, `Cargo.lock` and the updated `openspec/changes/remote-protocol-channel/tasks.md` and `design.md`. Push, then run `pnpm check:rust`. Verify: it exits 0.

Refuted findings: none.
