## MODIFIED Requirements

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
