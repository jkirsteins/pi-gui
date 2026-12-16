## MODIFIED Requirements

### Requirement: The message envelope is defined once in Rust and its TypeScript and Swift types are generated

The crate SHALL define the handshake messages, the message envelope and the projection types in one Rust source file. The envelope SHALL have the variants presence, subscribe, state snapshot, state change, page request, transcript page, section request, section page, command, command result and push registration. New fields SHALL be optional, so older messages read the same. Generated TypeScript and Swift types SHALL be committed, and a test SHALL fail when they differ from the generator.

#### Scenario: The committed generated types match the Rust types

- **WHEN** the test generates TypeScript and Swift from the envelope source file
- **THEN** the output equals the committed TypeScript file and the committed Swift file byte for byte
- **AND** the TypeScript output names every envelope variant, both handshake message types and the projection types `Project`, `ThreadSummary`, `ThreadStatus`, `TranscriptEntry`, `EntryKind`, `TranscriptPage`, `StateSnapshot`, `StateChange`, `ThreadAction`, `Card`, `CardClose`, `QuestionEntry` and `SectionPage`
- **AND** a `TranscriptEntry`, a `StateSnapshot` and a `StateChange` serialized before this change deserialize unchanged, and serialize back to the same JSON
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol generated generated_types_match_the_rust_envelope && node scripts/check-cargo-test.mjs pi-remote-protocol generated messages_serialized_before_cards_read_and_write_unchanged`
