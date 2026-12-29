# remote-threat-model Specification

## Purpose

TBD - created by archiving change remote-access-hardening. Update Purpose after archive.

## Requirements

### Requirement: The threat model names a test for every mitigation

`docs/remote-threat-model.md` SHALL cover the relay operator, a network attacker, a stolen phone and a leaked pairing QR code, each with mitigations and residual risks. Every mitigation SHALL name a test that proves it. A risk without such a test SHALL be a residual risk. The relay operator's residual risks SHALL name TASK-374.

#### Scenario: Every mitigation names a test that exists

- **WHEN** the threat model check reads `docs/remote-threat-model.md`
- **THEN** it finds the four level-2 sections, and in each a level-3 "Mitigations" list with at least one item and a level-3 "Residual risks" heading
- **AND** every item of every "Mitigations" list has at least one reference ``Test: `<path>` `<test name>` ``
- **AND** for every reference in the document, the file at that path exists, and it defines a test with exactly that name: a line with `fn <test name>(` in a `.rs` file, or `test(` followed by optional whitespace and `"<test name>"` in a `.mjs` file
- **AND** the text under the "Relay operator" "Residual risks" heading contains `TASK-374`
- **AND** the same check fails for a copy of the document in which one reference names a test that does not exist, for a copy whose path names a file that does not exist, for a copy with a "Mitigations" item without a reference, and for a copy without the "Stolen phone" section
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol threat_model the_threat_model_links_every_mitigation_to_an_existing_test`
