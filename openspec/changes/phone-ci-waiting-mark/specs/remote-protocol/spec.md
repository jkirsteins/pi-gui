## ADDED Requirements

### Requirement: A thread summary carries an optional CI wait source

`ThreadSummary` SHALL have the field `ci_waiting: Option<CiWaiting>`, with `#[serde(default, skip_serializing_if = "Option::is_none")]`. `CiWaiting` SHALL be a typeshare enum with the values `own` and `rolled_up` on the wire. The protocol version SHALL not change: a reader that does not know the field ignores it, and a summary without it reads as `None`.

#### Scenario: ci_waiting round-trips, is left out when absent, and old readers ignore it

- **WHEN** a `ThreadSummary` with `ci_waiting` `Own` is serialized
- **THEN** its JSON holds `"ci_waiting":"own"` and reads back equal
- **AND** with `RolledUp` the JSON holds `"ci_waiting":"rolled_up"` and reads back equal
- **AND** with `None` the JSON has no `ci_waiting` key
- **WHEN** the JSON `{"id":"t","project_id":"p","title":"T","status":"idle","needs_you":false}` is read
- **THEN** it reads as a summary with `ci_waiting` `None`
- **WHEN** a `state_snapshot` message whose thread holds `"ci_waiting":"rolled_up"` is read into a test-only struct that copies the summary fields of the previous protocol, without `ci_waiting`
- **THEN** it reads without an error
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol summary thread_summary_ci_waiting_round_trips_and_old_readers_ignore_it`
