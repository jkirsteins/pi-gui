## ADDED Requirements

### Requirement: Snapshots and changes may carry the subscribed thread's intent

`StateSnapshot` and `StateChange` SHALL have an optional `intent`: `ThreadIntent { kind, text }`, `kind` one of `understanding`, `unconfirmed`, `message` and `empty`. An empty `text` and an absent `intent` SHALL be left out of the JSON, so messages without them read and write as before and the protocol version SHALL NOT change. The generated TypeScript and Swift types and the README's Projection section SHALL include it.

#### Scenario: The intent round-trips and a snapshot without it is unchanged

- **WHEN** a test serializes and deserializes a `state_snapshot` whose `intent` is `{ kind: understanding, text: "## Goal" }`, a `state_change` whose `intent` is `{ kind: empty }`, and deserializes the JSON `{"type":"state_snapshot","content":{"seq":1,"projects":[],"threads":[]}}` and serializes it again
- **THEN** both messages with an intent come back equal; the snapshot's JSON has `"intent":{"kind":"understanding","text":"## Goal"}` and the change's JSON has `"intent":{"kind":"empty"}`
- **AND** the snapshot without an intent has `intent` absent and serializes to the same JSON byte for byte
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol intent the_intent_round_trips_and_a_snapshot_without_it_is_unchanged`
