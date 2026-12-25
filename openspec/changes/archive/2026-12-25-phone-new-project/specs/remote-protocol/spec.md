## MODIFIED Requirements

### Requirement: Peers agree on a protocol version in the handshake

Both sessions SHALL use the highest version in both peers' ranges. Ranges that do not overlap SHALL give both sides an incompatible-version result naming both ranges, open no session and use up no secret. The crate SHALL support versions 1 to 11. Each feature's first version is a `*_SINCE_VERSION` constant of the crate; the backlog messages need version 10 and the New project messages need version 11.

#### Scenario: Overlapping ranges agree on the highest common version

- **WHEN** a phone supporting versions 1 to 3 connects to a desktop supporting versions 2 to 4
- **AND** separately, a phone and a desktop that both use the crate's own supported range connect
- **AND** separately, a phone with the crate's own range connects to a desktop supporting versions 1 to 6, and another to a desktop supporting versions 1 to 5
- **THEN** both sessions of the first pair report version 3
- **AND** the crate's own supported range is 1 to 11, and both sessions of the second pair report version 11
- **AND** both sessions with the desktop supporting 1 to 6 report version 6, and both with the desktop supporting 1 to 5 report version 5
- **AND** the crate's `NEW_THREAD_SINCE_VERSION` is 4, its `PROJECT_ACTIONS_SINCE_VERSION` is 5, its `NEW_THREAD_OPTIONS_SINCE_VERSION` is 6, its `THREAD_MODEL_SINCE_VERSION` is 7, its `START_RETRY_SINCE_VERSION` is 8, its `ARCHIVE_SINCE_VERSION` is 9, its `BACKLOG_SINCE_VERSION` is 10 and its `NEW_PROJECT_SINCE_VERSION` is 11
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions overlapping_ranges_agree_on_the_highest_common_version`

#### Scenario: Disjoint ranges give an incompatible-version result naming both ranges

- **WHEN** a phone supporting versions 1 to 1 presents a valid pairing secret to a desktop supporting versions 2 to 3
- **THEN** the desktop's result is incompatible-version with its own range 2 to 3 and the phone's range 1 to 1, and the phone's result is incompatible-version with its own range 1 to 1 and the desktop's range 2 to 3
- **AND** no session opens, and the pairing secret can still be used afterwards
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions disjoint_ranges_give_incompatible_version_naming_both_ranges`

## ADDED Requirements

### Requirement: The envelope carries New project options and the create project command

The envelope SHALL have `new_project_options_request` (no content), `new_project_options` with a list `folders`, and `create_project` with `id`, `base_folder`, `name` and `text`. A folder SHALL have `path`, an optional list `projects` and an optional `project_count`. Empty lists and a zero count SHALL be left out of the JSON. A `create_project` without a required field, or with a field of the wrong type, SHALL NOT parse. Fields and JSON are in design.md, decision 1.

#### Scenario: New project messages have the documented JSON

- **WHEN** the test serializes and parses back the four messages of design.md, decision 1: the options request, the options with two folders, the options with no folder, and the `create_project`
- **THEN** each one equals its JSON string in design.md, decision 1, and parses back to the same value
- **AND** `{"type":"create_project","content":{"id":"s-x","base_folder":"/a","text":"t"}}` (no `name`) and `{"type":"create_project","content":{"id":"s-x","base_folder":"/a","name":"n","text":7}}` do not parse as a `Message`, so `Session::decrypt` refuses such a frame like any other frame that does not decode
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol new_project new_project_messages_have_the_documented_json`
