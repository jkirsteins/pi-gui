## ADDED Requirements

### Requirement: Thread summaries and pills carry an optional quiet mark

`ThreadSummary` and `TaskThread` SHALL have the field `quiet_mark: Option<QuietMark>`, with `#[serde(default, skip_serializing_if = "Option::is_none")]`. `QuietMark` SHALL be a typeshare struct with `kind: QuietKind` (wire "ci" or "sleeping"), `rolled_up: bool` (left out when false), and `wakes_at: Option<String>` (an ISO 8601 time, left out when absent). The protocol version SHALL not change: a reader that does not know the field ignores it, and a summary without it reads as `None`.

#### Scenario: quiet_mark round-trips, is left out when absent, and old readers ignore it

- **WHEN** a `ThreadSummary` with `quiet_mark` kind `Sleeping`, `rolled_up` false and `wakes_at` "2026-12-24T14:30:00.000Z" is serialized
- **THEN** its JSON holds `"quiet_mark":{"kind":"sleeping","wakes_at":"2026-12-24T14:30:00.000Z"}` and reads back equal
- **AND** a `TaskThread` with kind `Ci` and `rolled_up` true serializes to JSON holding `"quiet_mark":{"kind":"ci","rolled_up":true}` and reads back equal
- **AND** with `None` neither JSON has a `quiet_mark` key
- **WHEN** the JSON `{"id":"t","project_id":"p","title":"T","status":"idle","needs_you":false}` is read
- **THEN** it reads as a summary with `quiet_mark` `None`
- **WHEN** a `state_snapshot` message body whose thread and whose `task_threads` pill hold a `quiet_mark` is read into test-only structs that copy the summary and pill fields of the previous protocol, without `quiet_mark`
- **THEN** it reads without an error
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol summary quiet_marks_round_trip_and_old_readers_ignore_them`
