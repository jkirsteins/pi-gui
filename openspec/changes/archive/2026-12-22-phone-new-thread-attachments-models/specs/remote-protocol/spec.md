## MODIFIED Requirements

### Requirement: Peers agree on a protocol version in the handshake

Both sessions SHALL use the highest version in both peers' ranges. Ranges that do not overlap SHALL give both sides an incompatible-version result naming both ranges, open no session and use up no secret. The crate SHALL support versions 1 to 6. Images need version 2, uploads 3, `start_thread` and project icons 4, project header actions, script lists and run output 5, and New thread options, start picks and start uploads 6.

#### Scenario: Overlapping ranges agree on the highest common version

- **WHEN** a phone supporting versions 1 to 3 connects to a desktop supporting versions 2 to 4
- **AND** separately, a phone and a desktop that both use the crate's own supported range connect
- **AND** separately, a phone with the crate's own range connects to a desktop supporting versions 1 to 5, and another to a desktop supporting versions 1 to 4
- **THEN** both sessions of the first pair report version 3
- **AND** the crate's own supported range is 1 to 6, and both sessions of the second pair report version 6
- **AND** both sessions with the desktop supporting 1 to 5 report version 5, and both with the desktop supporting 1 to 4 report version 4
- **AND** the crate's `NEW_THREAD_SINCE_VERSION` is 4, its `PROJECT_ACTIONS_SINCE_VERSION` is 5 and its `NEW_THREAD_OPTIONS_SINCE_VERSION` is 6
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions overlapping_ranges_agree_on_the_highest_common_version`

#### Scenario: Disjoint ranges give an incompatible-version result naming both ranges

- **WHEN** a phone supporting versions 1 to 1 presents a valid pairing secret to a desktop supporting versions 2 to 3
- **THEN** the desktop's result is incompatible-version with its own range 2 to 3 and the phone's range 1 to 1, and the phone's result is incompatible-version with its own range 1 to 1 and the desktop's range 2 to 3
- **AND** no session opens, and the pairing secret can still be used afterwards
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions disjoint_ranges_give_incompatible_version_naming_both_ranges`

## ADDED Requirements

### Requirement: The envelope carries New thread options, start picks and start uploads

The envelope SHALL have `new_thread_options_request` and `new_thread_options`. `start_thread` SHALL have the optional fields `model`, `thinking_level` and `attachments`, and `upload_start` an optional `thread`. Each optional field SHALL be left out of the JSON when it is empty, so older JSON reads and writes as before. Fields and JSON are in design.md, decision 1.

#### Scenario: New thread options and start uploads have the documented JSON and older JSON is unchanged

- **WHEN** the test serializes and parses back the five messages of design.md, decision 1: the options request, the options with one model, the options with nothing, the `start_thread` with a model, a thinking level and two attachments, and the `upload_start` with no thread
- **THEN** each one equals its JSON string in design.md, decision 1, and parses back to the same value
- **AND** the `start_thread` with id "c1", project "p", environment `worktree`, kind `plan`, text "Build it" and no picks is still `{"type":"start_thread","content":{"id":"c1","project":"p","environment":"worktree","kind":"plan","text":"Build it"}}`
- **AND** an `upload_start` with thread "t" is `{"type":"upload_start","content":{"upload":"c1-0","command":"c1","thread":"t","kind":"file","name":"n.txt","size":3}}`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol new_thread new_thread_options_and_start_uploads_have_the_documented_json`
