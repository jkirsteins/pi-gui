## MODIFIED Requirements

### Requirement: Peers agree on a protocol version in the handshake

Both sessions SHALL use the highest version in both peers' ranges. Ranges that do not overlap SHALL give both sides an incompatible-version result naming both ranges, open no session and use up no secret. The crate SHALL support versions 1 to 7. Images need version 2, uploads 3, `start_thread` and project icons 4, project header actions, script lists and run output 5, New thread options, start picks and start uploads 6, and thread model options and the set model and set thinking level actions 7.

#### Scenario: Overlapping ranges agree on the highest common version

- **WHEN** a phone supporting versions 1 to 3 connects to a desktop supporting versions 2 to 4
- **AND** separately, a phone and a desktop that both use the crate's own supported range connect
- **AND** separately, a phone with the crate's own range connects to a desktop supporting versions 1 to 6, and another to a desktop supporting versions 1 to 5
- **THEN** both sessions of the first pair report version 3
- **AND** the crate's own supported range is 1 to 7, and both sessions of the second pair report version 7
- **AND** both sessions with the desktop supporting 1 to 6 report version 6, and both with the desktop supporting 1 to 5 report version 5
- **AND** the crate's `NEW_THREAD_SINCE_VERSION` is 4, its `PROJECT_ACTIONS_SINCE_VERSION` is 5, its `NEW_THREAD_OPTIONS_SINCE_VERSION` is 6 and its `THREAD_MODEL_SINCE_VERSION` is 7
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions overlapping_ranges_agree_on_the_highest_common_version`

#### Scenario: Disjoint ranges give an incompatible-version result naming both ranges

- **WHEN** a phone supporting versions 1 to 1 presents a valid pairing secret to a desktop supporting versions 2 to 3
- **THEN** the desktop's result is incompatible-version with its own range 2 to 3 and the phone's range 1 to 1, and the phone's result is incompatible-version with its own range 1 to 1 and the desktop's range 2 to 3
- **AND** no session opens, and the pairing secret can still be used afterwards
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions disjoint_ranges_give_incompatible_version_naming_both_ranges`

## ADDED Requirements

### Requirement: The envelope carries thread model options and model and thinking picks

The envelope SHALL have `thread_model_options_request` and `thread_model_options`. `ThreadAction` SHALL have `set_model` and `set_thinking_level`. An empty list in `thread_model_options` SHALL be left out of the JSON. Fields and JSON are in design.md, decision 1.

#### Scenario: Thread model options and picks have the documented JSON

- **WHEN** the test serializes and parses back the five messages of design.md, decision 1: the options request, the options with one model and two levels, the options with nothing, the `command` with `set_model`, and the `command` with `set_thinking_level`
- **THEN** each one equals its JSON string in design.md, decision 1, and parses back to the same value
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol thread_model thread_model_options_and_picks_have_the_documented_json`
