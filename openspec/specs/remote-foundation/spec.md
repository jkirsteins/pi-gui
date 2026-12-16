# remote-foundation Specification

## Purpose

TBD - created by archiving change remote-foundation. Update Purpose after archive.

## Requirements

### Requirement: One command checks the Rust workspace

The repository SHALL have one Cargo workspace at its root that includes a `pi-remote-protocol` crate. One documented command, `pnpm check:rust`, SHALL run `cargo fmt --check`, `cargo clippy` with warnings denied and `cargo test` on every member of that workspace, and SHALL exit non-zero when any of the three fails.

#### Scenario: The workspace passes, and each kind of failure fails the command

- **WHEN** `pnpm check:rust` runs at the repository root
- **THEN** it exits 0, and `cargo metadata` lists `pi-remote-protocol` as a workspace member
- **AND** when the same script runs in a small temporary workspace that has an unformatted file, then one that has a clippy warning, then one that has a failing test, it exits non-zero each time
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/check-rust.test.mjs "check:rust passes on the repository workspace and fails on a format, clippy or test failure"`

### Requirement: A Crux core with BoltFFI bindings runs in the iOS simulator

The repository SHALL hold a spike that builds a Crux 0.20 core, its BoltFFI Swift package and its generated Swift types from the command line, builds a SwiftUI app on them with the installed Xcode, and runs that app in an iOS simulator.

#### Scenario: The spike app shows a view model made by the Rust core

- **WHEN** the spike's check script runs
- **THEN** it creates a new iOS simulator, installs and launches the spike app in it, and the app prints `CRUX_SPIKE_VIEW=Count is: 1`, which is the view model text the Rust core returns after one Increment event
- **AND** the script deletes the simulator it created, and exits non-zero when that line is missing
- **Verified by:** `bash spikes/remote-foundation/crux-ios/check.sh`

### Requirement: A napi-rs addon loads in a utility process of the packaged app

The repository SHALL hold a spike that loads a napi-rs addon in an Electron utility process of a packaged macOS pi-gui build. The spike SHALL NOT change what a normal pi-gui build ships.

#### Scenario: The packaged app's utility process calls the addon

- **WHEN** the spike's check script runs
- **THEN** it builds the addon, packages pi-gui for macOS into a separate output folder with the addon and an entry script inside the app, launches the packaged app, and forks a utility process on that entry script inside `app.asar`
- **AND** the utility process reports `process.type` "utility" and the result 5 for the addon's `spikeAdd(2, 3)`
- **AND** afterwards the staged files are gone from the desktop app's normal build output, and the script exits non-zero when any of this fails
- **Verified by:** `bash spikes/remote-foundation/napi-electron/check.sh`

### Requirement: The relay spike runs on the local Workers runtime

The repository SHALL hold a spike Worker with a SQLite-backed Durable Object per room that uses WebSocket Hibernation, forwards frames between the two clients of a room and reports a disconnect. Its push route SHALL refuse requests without the Worker's bearer secret, sign an ES256 JWT with WebCrypto and call APNs with `fetch`. Its checks SHALL run against `wrangler dev` with no login, no APNs key and no deploy.

#### Scenario: Frames are relayed and a disconnect is reported

- **WHEN** clients "a" and "b" join one room of the relay running under `wrangler dev`, "a" sends a text frame, "b" sends a binary frame, and then "a" closes its connection
- **THEN** "b" receives the text unchanged, "a" receives the same bytes, and "b" then receives `{"presence":"peer-left","role":"a"}`
- **Verified by:** `pnpm --dir spikes/remote-foundation/relay install --ignore-workspace --frozen-lockfile && node plugins/lifecycle/bin/check.mjs spikes/remote-foundation/relay/test/relay.test.mjs "two clients exchange text and binary frames and the other learns of a disconnect"`

#### Scenario: A Noise handshake succeeds through the relay

- **WHEN** the Rust Noise spike runs against the relay under `wrangler dev`, so two peers join one room, complete a `Noise_XX_25519_ChaChaPoly_BLAKE2s` handshake and send one encrypted message each way
- **THEN** the responder decrypts "ping", the initiator decrypts "pong", and the spike prints `NOISE_OK` and exits 0
- **Verified by:** `pnpm --dir spikes/remote-foundation/relay install --ignore-workspace --frozen-lockfile && node plugins/lifecycle/bin/check.mjs spikes/remote-foundation/relay/test/relay.test.mjs "two Rust peers complete a Noise XX handshake through the relay"`

#### Scenario: The push route needs the bearer secret and sends a signed APNs request

- **WHEN** the relay runs under `wrangler dev` with a bearer secret and with its APNs origin pointing at a local mock server, and the push route is called with a throwaway P-256 key, first without the secret and then with it
- **THEN** the call without the secret gets 401 and the mock receives nothing
- **AND** with the secret, the mock receives `POST /3/device/<token>` with the given `apns-topic`, `apns-push-type: alert` and a bearer JWT whose header is `{"alg":"ES256","kid":<key id>}`, whose claims hold the team id as `iss` and an `iat`, and whose signature verifies with the throwaway public key, and the route returns the mock's status and `apns-id`
- **AND** when the relay runs without a bearer secret, a call that sends any bearer gets 401
- **Verified by:** `pnpm --dir spikes/remote-foundation/relay install --ignore-workspace --frozen-lockfile && node plugins/lifecycle/bin/check.mjs spikes/remote-foundation/relay/test/relay.test.mjs "the push route needs the bearer secret and sends a signed APNs request"`

### Requirement: The remote architecture doc records the decisions, the layout and the proofs

`docs/remote-architecture.md` SHALL record the epic's confirmed decisions, the repository layout, each assumption's result with versions and commands, and the evidence of the one-time cloud runs. A failed assumption SHALL name its replacement and the user's agreement. `docs/architecture.md` SHALL link to it. No secret SHALL be committed. Known test data SHALL be allowed only by its exact value, never by its folder.

#### Scenario: Each assumption has a result, versions and commands

- **WHEN** the doc's sections for assumptions (a) to (e) are read
- **THEN** each has a result that is "Holds" or "Fails", a versions line with at least one version number, and a commands block that is not empty
- **AND** a section whose result is "Fails" also names a replacement and records the user's agreement
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/remote-architecture-doc.test.mjs "each assumption has a result, versions and commands"`

#### Scenario: The deployed relay run on the Workers Free plan is recorded

- **WHEN** the doc's deployed relay run section is read
- **THEN** it names `pi-remote-spike.janis-kirsteins.workers.dev`, the Workers Free plan and the date of the run, shows the relay client and Noise spike commands, and shows their output with `"presence":"peer-left"` and `NOISE_OK`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/remote-architecture-doc.test.mjs "the deployed relay run on the Workers Free plan is recorded"`

#### Scenario: The real APNs sandbox push is recorded

- **WHEN** the doc's APNs sandbox push section is read
- **THEN** it names `api.sandbox.push.apple.com` and the date of the run, shows the push command, shows `status: 200` and an `apns-id` in UUID form, and says that no secret is left on the Worker
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/remote-architecture-doc.test.mjs "the real APNs sandbox push is recorded"`

#### Scenario: The decisions and the layout are recorded and linked

- **WHEN** the doc and `docs/architecture.md` are read
- **THEN** the doc lists the epic's ten confirmed decisions as a numbered list that covers the desktop as source of truth, the Durable Object relay with WebSocket Hibernation, Noise encryption, the Crux core, the napi-rs addon, APNs from the Worker, the App Store, the kirsteins.me relay domain and dogfooding
- **AND** its layout section names the root `Cargo.toml`, `crates/pi-remote-protocol/`, `crates/pi-remote-node/`, `crates/pi-remote-core/`, `apps/relay/`, `apps/ios/` and `spikes/remote-foundation/`
- **AND** `docs/architecture.md` links to `remote-architecture.md`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/remote-architecture-doc.test.mjs "the decisions and the layout are recorded and linked"`

#### Scenario: No secret is committed

- **WHEN** every file tracked by git is read
- **THEN** none holds a PEM private key, a run of 100 or more hex digits, or a `PUSH_BEARER` value, and no tracked file name ends in `.p8`
- **AND** a hex run is ignored only when its exact value is on the allow-list of known test data, and each allow-list entry says why it is allowed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/remote-architecture-doc.test.mjs "no APNs key, device token or bearer secret is committed"`

#### Scenario: Planted secrets are caught

- **WHEN** the secret scan reads three planted files that are not on disk: one with a PEM private key header, one with an unlisted run of 100 or more hex digits, and one with a `PUSH_BEARER` value
- **THEN** the scan reports each planted file with its rule
- **AND** the test builds every planted value at run time, so the test file holds no literal secret
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/remote-architecture-doc.test.mjs "planted secrets are caught"`
