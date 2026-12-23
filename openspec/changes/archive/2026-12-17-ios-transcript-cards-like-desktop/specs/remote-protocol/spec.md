## MODIFIED Requirements

### Requirement: Peers agree on a protocol version in the handshake

The phone SHALL send its supported version range in the first handshake message. The desktop SHALL reply with the highest version both support, and both sessions SHALL report it. When the ranges do not overlap, both sides SHALL get an incompatible-version result naming both ranges, no session SHALL open, and no pairing secret SHALL be used up. The crate SHALL support versions 1 and 2. Version 2 adds the image messages; a peer SHALL send an image message only on a session of version 2 or higher.

#### Scenario: Overlapping ranges agree on the highest common version

- **WHEN** a phone supporting versions 1 to 3 connects to a desktop supporting versions 2 to 4
- **AND** separately, a phone and a desktop that both use the crate's own supported range connect
- **AND** separately, a phone with the crate's own range connects to a desktop supporting versions 1 to 1
- **THEN** both sessions of the first pair report version 3
- **AND** the crate's own supported range is 1 to 2, and both sessions of the second pair report version 2
- **AND** both sessions of the third pair report version 1
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions overlapping_ranges_agree_on_the_highest_common_version`

#### Scenario: Disjoint ranges give an incompatible-version result naming both ranges

- **WHEN** a phone supporting versions 1 to 1 presents a valid pairing secret to a desktop supporting versions 2 to 3
- **THEN** the desktop's result is incompatible-version with its own range 2 to 3 and the phone's range 1 to 1, and the phone's result is incompatible-version with its own range 1 to 1 and the desktop's range 2 to 3
- **AND** no session opens, and the pairing secret can still be used afterwards
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions disjoint_ranges_give_incompatible_version_naming_both_ranges`

### Requirement: The message envelope is defined once in Rust and its TypeScript and Swift types are generated

The crate SHALL define the handshake messages, the envelope and the projection types in one Rust source file. The envelope SHALL have the variants presence, subscribe, state snapshot, state change, page request, transcript page, section request, section page, command, command result, push registration, image request, image page and image missing. New fields SHALL be optional. Generated TypeScript and Swift types SHALL be committed, and a test SHALL fail when they differ.

#### Scenario: The committed generated types match the Rust types

- **WHEN** the test generates TypeScript and Swift from the envelope source file
- **THEN** the output equals the committed TypeScript file and the committed Swift file byte for byte
- **AND** the TypeScript output names every envelope variant, both handshake message types and the projection types `Project`, `ThreadSummary`, `ThreadStatus`, `TranscriptEntry`, `EntryKind`, `TranscriptPage`, `StateSnapshot`, `StateChange`, `ThreadAction`, `Card`, `CardClose`, `QuestionEntry`, `SectionPage`, `ToolCall`, `ImageSource` and `ImagePage`
- **AND** a `TranscriptEntry`, a `StateSnapshot` and a `StateChange` serialized before this change deserialize unchanged, and serialize back to the same JSON
- **AND** a `TranscriptEntry` with `images`, `tool` and `worked_ms` set, an `image_request` for an attachment, an `image_request` for a file, an `image_page` and an `image_missing` serialize to the exact JSON written in the test, and that JSON reads back equal
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol generated generated_types_match_the_rust_envelope`
