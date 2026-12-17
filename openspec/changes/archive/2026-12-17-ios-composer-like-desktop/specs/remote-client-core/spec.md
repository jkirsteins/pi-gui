## ADDED Requirements

### Requirement: The composer view carries the model, the thinking level, the run state and staleness

`ComposerView` SHALL have `model` and `thinking_level`, copied from the open thread's summary, `running`, true when the open thread runs and the view is not stale, and `stale`, equal to the view model's `stale`. The demo threads SHALL have the model "claude-bridge:claude-opus-5-5" and the thinking level "medium".

#### Scenario: The composer view follows the summary, the run state and the connection

- **WHEN** a paired core shows thread T open, idle, with the model "claude-bridge:claude-opus-5-5" and the thinking level "medium"
- **THEN** the composer view has that model and thinking level, and is not running and not stale
- **WHEN** a change makes T running
- **THEN** the composer view is running
- **WHEN** the relay reports the desktop offline
- **THEN** the composer view is stale and not running, and still has the model and the thinking level
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror composer_view_follows_the_summary_the_run_state_and_the_connection`
