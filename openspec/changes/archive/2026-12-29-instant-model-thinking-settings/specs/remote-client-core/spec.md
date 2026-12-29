## ADDED Requirements

### Requirement: A pick shows at once and sends a command

The user SHALL be able to pick only when the composer lists options, the view is current, the thread is not running and no other command of the open thread waits for its answer. A pick SHALL show at once and send `set_model` or `set_thinking_level`. It SHALL NOT block another pick, a message or a queue change. A refused pick SHALL show the old value and the desktop's reason. A lost connection SHALL drop each unanswered pick in the same way.

#### Scenario: A pick shows at once, and a refused pick shows the old value and the reason

- **GIVEN** the core holds the options of the scenario "Thread model options follow the open thread" for the open idle thread T1, whose summary has the model "anthropic:claude-x" and the thinking level "low"
- **WHEN** the shell picks the model "anthropic" / "claude-b"
- **THEN** the core sends `command` "c1" for T1 with `set_model` "anthropic" / "claude-b", the composer shows the model "anthropic:claude-b", is not pending, and the user can pick
- **WHEN** the shell picks the thinking level "high" before the answer comes
- **THEN** the core sends `command` "c2" for T1 with `set_thinking_level` "high", and the composer shows "high"
- **WHEN** the desktop answers `command_result` "c2" `ok` false with "Unknown thinking level."
- **THEN** the composer shows the thinking level "low", the model "anthropic:claude-b" and the error "Unknown thinking level."
- **WHEN** the connection closes before the answer to "c1"
- **THEN** the composer shows the model "anthropic:claude-x" and the error "Not confirmed: the connection was lost."
- **WHEN** the core is online again and the desktop sends a change that makes T1 running
- **THEN** the user cannot pick, and a pick sends nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core thread_model a_pick_shows_at_once_and_a_refused_pick_shows_the_old_value`

### Requirement: An accepted pick never flips back

When the desktop accepts a pick, the core SHALL keep showing it until the thread's state has that value. A state with another value SHALL NOT end it, because that state can come from an older pick. The core SHALL stop holding an accepted pick after 2 seconds, so a pick that the desktop adjusted, or a change made elsewhere, shows within 2 seconds.

#### Scenario: The chip keeps the pick when the answer comes before the state change

- **GIVEN** T1 is open and idle with the model "anthropic:claude-x" and the thinking level "low"
- **WHEN** the shell picks the model "anthropic" / "claude-b", and the desktop answers `ok` true before it sends a state change
- **THEN** the composer still shows "anthropic:claude-b"
- **WHEN** a state change for T1 arrives that has a new title and still the model "anthropic:claude-x"
- **THEN** the composer still shows "anthropic:claude-b"
- **WHEN** the state change with "anthropic:claude-b" arrives, and later one with "anthropic:claude-x"
- **THEN** the composer shows "anthropic:claude-b" and then "anthropic:claude-x"
- **WHEN** the shell picks the thinking level "high", the desktop answers `ok` true, and 2 seconds pass with no state change
- **THEN** the composer shows "high" until then, and "low" after
- **WHEN** the shell picks the thinking level "medium" and then "high", the desktop answers `ok` true to both, and then sends a state change with "medium"
- **THEN** the composer still shows "high"
- **WHEN** the state change with "high" arrives, and later one with "low"
- **THEN** the composer shows "high" and then "low"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core thread_model an_accepted_pick_never_flips_back_before_the_state_change`

## MODIFIED Requirements

### Requirement: The composer view carries the model, the thinking level, the run state and staleness

`ComposerView` SHALL have `model` and `thinking_level`: the open thread's held pick when there is one, else the value of its summary. It SHALL have `running`, true when the open thread runs and the view is not stale, and `stale`, equal to the view model's `stale`.

#### Scenario: The composer view follows the summary, the run state and the connection

- **WHEN** a paired core shows thread T open, idle, with the model "claude-bridge:claude-opus-5-5" and the thinking level "medium"
- **THEN** the composer view has that model and thinking level, and is not running and not stale
- **WHEN** a change makes T running
- **THEN** the composer view is running
- **WHEN** the relay reports the desktop offline
- **THEN** the composer view is stale and not running, and still has the model and the thinking level
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror composer_view_follows_the_summary_the_run_state_and_the_connection`

## REMOVED Requirements

### Requirement: A pick sends a command like the desktop picker allows

**Reason**: A pick no longer waits for the answer to the pick before it, and no longer makes the composer pending.
**Migration**: See "A pick shows at once and sends a command".
