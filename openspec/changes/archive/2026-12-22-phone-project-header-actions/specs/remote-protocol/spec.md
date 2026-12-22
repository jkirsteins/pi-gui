## ADDED Requirements

### Requirement: The envelope carries project header actions, script lists and run output

The envelope SHALL have `project_command`, `scripts_request`, `scripts`, `watch_run`, `run_output` and `run_missing`, with the fields of design.md, decision 1. `command_result` SHALL have an optional `run`, and `Project` SHALL have the optional fields `offers_run` and `offers_remove_worktree`. Each optional field SHALL be left out of the JSON when it is false, none or empty, so older JSON reads and writes as before.

#### Scenario: Project action messages have the documented JSON and older JSON is unchanged

- **WHEN** the test serializes and parses back a `project_command` with id "c1" and project "p" for each of the seven actions (`rename` "New", `hide_icon`, `detect_icon`, `remove_worktree`, `remove`, `run_script` "root:dev" and `stop_run` "run-a"), a `scripts_request` for "p", a `scripts` for "p" with folder "pi-gui", branch "main" and the group "package.json" holding "root:dev" ("dev", "vite", run "run-a") and "root:build" ("build", "tsc -b"), a `scripts` for "nope" with folder "" and the error "Unknown project", a `watch_run` with run "run-a" and one with no run, a `run_output` for "run-a" named "dev" with command "pnpm run dev", state `failed`, end label "Exit code 3", text "done\n" and `replace` true, a `run_missing` for "gone", a `command_result` "c1" with `ok` true and run "run-a", and a project "p" named "P" with both new offers true
- **THEN** each one equals its JSON string in design.md, decision 1, and parses back equal
- **AND** a project "p" named "P" with no offers and no icon is `{"id":"p","name":"P"}`, and a `command_result` "c1" with `ok` true and neither thread nor run is `{"type":"command_result","content":{"id":"c1","ok":true}}`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol project_actions project_action_messages_have_the_documented_json_and_older_json_is_unchanged`

## MODIFIED Requirements

### Requirement: Peers agree on a protocol version in the handshake

Both sessions SHALL use the highest version in both peers' ranges. Ranges that do not overlap SHALL give both sides an incompatible-version result naming both ranges, open no session and use up no secret. The crate SHALL support versions 1 to 5. Image messages SHALL need version 2, upload messages and attachment ids version 3, `start_thread` and the `project_icon` source version 4, and `project_command`, `scripts_request`, `scripts`, `watch_run`, `run_output` and `run_missing` version 5.

#### Scenario: Overlapping ranges agree on the highest common version

- **WHEN** a phone supporting versions 1 to 3 connects to a desktop supporting versions 2 to 4
- **AND** separately, a phone and a desktop that both use the crate's own supported range connect
- **AND** separately, a phone with the crate's own range connects to a desktop supporting versions 1 to 3
- **THEN** both sessions of the first pair report version 3
- **AND** the crate's own supported range is 1 to 5, and both sessions of the second pair report version 5
- **AND** both sessions of the third pair report version 3
- **AND** the crate's `NEW_THREAD_SINCE_VERSION` is 4 and its `PROJECT_ACTIONS_SINCE_VERSION` is 5
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions overlapping_ranges_agree_on_the_highest_common_version`

#### Scenario: Disjoint ranges give an incompatible-version result naming both ranges

- **WHEN** a phone supporting versions 1 to 1 presents a valid pairing secret to a desktop supporting versions 2 to 3
- **THEN** the desktop's result is incompatible-version with its own range 2 to 3 and the phone's range 1 to 1, and the phone's result is incompatible-version with its own range 1 to 1 and the desktop's range 2 to 3
- **AND** no session opens, and the pairing secret can still be used afterwards
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions disjoint_ranges_give_incompatible_version_naming_both_ranges`
