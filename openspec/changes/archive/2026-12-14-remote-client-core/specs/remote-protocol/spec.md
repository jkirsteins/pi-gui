# Spec Delta

## MODIFIED Requirements

### Requirement: The message envelope is defined once in Rust and its TypeScript and Swift types are generated

The crate SHALL define the handshake messages, the message envelope and the projection types in one Rust source file. The envelope SHALL have the variants presence, subscribe, state snapshot, state change, page request, transcript page, command, command result and push registration. TypeScript and Swift types generated from that file SHALL be committed, and a test SHALL fail when they differ from the generator's output.

#### Scenario: The committed generated types match the Rust types

- **WHEN** the test generates TypeScript and Swift from the envelope source file
- **THEN** the output equals the committed TypeScript file and the committed Swift file byte for byte
- **AND** the TypeScript output names every envelope variant, both handshake message types and the projection types `Project`, `ThreadSummary`, `ThreadStatus`, `TranscriptEntry`, `EntryKind`, `TranscriptPage`, `StateSnapshot`, `StateChange` and `ThreadAction`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol generated generated_types_match_the_rust_envelope`

### Requirement: The crate README documents the protocol and the threat model

The crate SHALL have a `README.md` that documents the protocol (pairing payload, handshake, version negotiation, frames, envelope and how it grows, and the projection) and the threat model, with one section on what the relay can see and one on what it cannot see.

#### Scenario: The README has the protocol and threat model sections

- **WHEN** the test reads the crate's `README.md`
- **THEN** it has the headings `## Protocol`, `### Projection`, `## Threat model`, `### What the relay can see` and `### What the relay cannot see`, and each has text under it
- **AND** the text under `### Projection` names `subscribe`, `state_snapshot`, `state_change`, `page_request`, `transcript_page`, `command` and `command_result`, and the fields `seq` and `base`
- **AND** a README whose `### Projection` section lacks one of these names, or has no such section, fails the check
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_documents_the_protocol_and_threat_model`
