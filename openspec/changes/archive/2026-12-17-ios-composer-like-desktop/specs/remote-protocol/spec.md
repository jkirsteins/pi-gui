## ADDED Requirements

### Requirement: A thread summary may carry the model and the thinking level

`ThreadSummary` SHALL have the optional fields `model` (the label `<provider>:<model id>`) and `thinking_level`. Both SHALL default to none when they are missing from the JSON and SHALL be left out of the JSON when they are none. The protocol version SHALL NOT change.

#### Scenario: The fields are optional and round trip

- **WHEN** a summary JSON without `model` and `thinking_level` is parsed, and summaries with and without both fields are written to JSON and read back
- **THEN** the parse succeeds with both fields none, a summary without them writes no `model` or `thinking_level` key, and a summary with "claude-bridge:claude-opus-5-5" and "medium" reads back equal
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol summary thread_summary_model_and_thinking_level_are_optional`
