## ADDED Requirements

### Requirement: The protocol README states the compatibility policy and links the threat model

`crates/pi-remote-protocol/README.md` SHALL have a "Compatibility policy" section that names the current `SUPPORTED_VERSIONS` range and states the policy: every release keeps every older protocol version, and the minimum is raised only for a change that cannot be made backward compatible, and only to a version that shipped in an earlier release of both the app and the desktop. Its "Threat model" section SHALL link the full threat model in `docs/remote-threat-model.md`.

#### Scenario: The README states the policy and the current range, and links the threat model

- **WHEN** the readme test reads `crates/pi-remote-protocol/README.md`
- **THEN** it has a level-3 heading "Compatibility policy" with text under it
- **AND** that text contains `SUPPORTED_VERSIONS`, the words "versions <min> to <max>" built from `SUPPORTED_VERSIONS.min` and `SUPPORTED_VERSIONS.max` (today "versions 1 to 4"), and the three phrases "every older protocol version", "backward compatible" and "earlier release of both the app and the desktop"
- **AND** the README does not contain the text "version 1 only"
- **AND** the text of its level-2 "Threat model" section contains the link target `../../docs/remote-threat-model.md`
- **AND** the same check fails for a copy of the README whose "Compatibility policy" text names "versions 1 to 3" instead, and for a copy without the "Compatibility policy" heading
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_states_the_compatibility_policy_and_the_supported_range`

### Requirement: The relay cannot change the version ranges

The version ranges travel inside the encrypted and authenticated handshake messages. A relay that changes a handshake message SHALL NOT be able to make the two sides agree on another version: the changed message SHALL be refused.

#### Scenario: A changed hello or reply is refused

- **WHEN** a phone with range 1 to 4 starts a pairing with a desktop with range 1 to 4, and the test flips one bit in the last byte of the phone's first handshake message before the desktop's `respond` reads it
- **THEN** `respond` returns no reply and the refusal `Handshake`, and the device registry is unchanged
- **AND** when the phone starts again with a new seed, the desktop accepts the unchanged first message, and the test flips one bit in the last byte of the desktop's reply, the phone's `finish` returns `InitiatorError::Handshake`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions a_relay_cannot_change_the_version_ranges`
