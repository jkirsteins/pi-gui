## ADDED Requirements

### Requirement: The composer holds the open thread's model options

When a thread opens on version 7 or higher or in the demo, the core SHALL ask for its model options, and ask again after a resync when it holds none. The composer SHALL list the open thread's models and thinking levels. An answer for another thread SHALL be ignored. Below version 7 the core SHALL ask nothing and list none. Details are in design.md, decision 4.

#### Scenario: Thread model options follow the open thread

- **WHEN** the core is paired on a session of version 7, the desktop sends a snapshot with the idle threads T1 and T2, and the shell opens T1
- **THEN** the core sends `thread_model_options_request` for T1
- **WHEN** the desktop answers `thread_model_options` for T1 with the models "anthropic" / "claude-x" "Claude X" and "anthropic" / "claude-b" "Claude B" and the thinking levels "low" and "high"
- **THEN** the composer lists those two models in that order and the thinking levels "low" and "high", and the user can pick
- **WHEN** the shell opens T2, and the desktop then answers a second `thread_model_options` for T1
- **THEN** the core sends `thread_model_options_request` for T2, and the composer lists no models and no thinking levels
- **WHEN** the core reconnects to a desktop of version 6 with T2 open
- **THEN** it sends no `thread_model_options_request`, and the composer lists no models and no thinking levels and the user cannot pick
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core thread_model thread_model_options_follow_the_open_thread`

### Requirement: A pick sends a command like the desktop picker allows

The user SHALL be able to pick only when the composer lists options, the view is current, the thread is not running and no command of the open thread waits for its answer. A pick SHALL send `set_model` or `set_thinking_level` for the open thread as a command. A refused pick SHALL show the desktop's reason in the composer. Details are in design.md, decision 4.

#### Scenario: A pick sends its command and waits for the desktop's answer

- **WHEN** the core holds the options of the scenario above for the open idle thread T1, and the shell picks the model "anthropic" / "claude-b"
- **THEN** the core sends `command` "c1" for T1 with `set_model` "anthropic" / "claude-b", the composer is pending and the user cannot pick
- **WHEN** the shell picks the thinking level "high" before the answer comes
- **THEN** the core sends nothing
- **WHEN** the desktop answers `command_result` "c1" `ok` true, and the shell picks the thinking level "high"
- **THEN** the core sends `command` "c2" for T1 with `set_thinking_level` "high"
- **WHEN** the desktop answers `command_result` "c2" `ok` false with "Unknown thinking level."
- **THEN** the composer shows the error "Unknown thinking level." and the user can pick again
- **WHEN** the desktop sends a change that makes T1 running
- **THEN** the user cannot pick, and a pick sends nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core thread_model a_pick_sends_its_command_and_waits_for_the_desktops_answer`
