## MODIFIED Requirements

### Requirement: Peers agree on a protocol version in the handshake

Both sessions SHALL use the highest version in both peers' ranges. Ranges that do not overlap SHALL give both sides an incompatible-version result naming both ranges, open no session and use up no secret. The crate SHALL support versions 1 to 4. Image messages SHALL need version 2, upload messages and attachment ids version 3, and `start_thread` and the `project_icon` source version 4.

#### Scenario: Overlapping ranges agree on the highest common version

- **WHEN** a phone supporting versions 1 to 3 connects to a desktop supporting versions 2 to 4
- **AND** separately, a phone and a desktop that both use the crate's own supported range connect
- **AND** separately, a phone with the crate's own range connects to a desktop supporting versions 1 to 3
- **THEN** both sessions of the first pair report version 3
- **AND** the crate's own supported range is 1 to 4, and both sessions of the second pair report version 4
- **AND** both sessions of the third pair report version 3
- **AND** the crate's `NEW_THREAD_SINCE_VERSION` is 4
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions overlapping_ranges_agree_on_the_highest_common_version`

#### Scenario: Disjoint ranges give an incompatible-version result naming both ranges

- **WHEN** a phone supporting versions 1 to 1 presents a valid pairing secret to a desktop supporting versions 2 to 3
- **THEN** the desktop's result is incompatible-version with its own range 2 to 3 and the phone's range 1 to 1, and the phone's result is incompatible-version with its own range 1 to 1 and the desktop's range 2 to 3
- **AND** no session opens, and the pairing secret can still be used afterwards
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions disjoint_ranges_give_incompatible_version_naming_both_ranges`

## ADDED Requirements

### Requirement: The envelope carries thread starts, project capabilities and project icons

The envelope SHALL have a `start_thread` message with `id`, `project`, `environment` (`local` or `worktree`), `kind` (`spec` or `plan`) and `text`. `command_result` SHALL have an optional `thread`. `Project` SHALL have the optional fields `offers_worktree`, `offers_task_kind` and `icon`. `ImageSource` SHALL have a `project_icon` variant with `project` and `icon`. Each optional field SHALL be left out of the JSON when it is false or empty, so older JSON reads and writes as before.

#### Scenario: New thread messages have the documented JSON and older JSON is unchanged

- **WHEN** the test serializes and parses back a `start_thread` with id "c1", project "p", environment `worktree`, kind `plan` and text "Build it"
- **THEN** it is `{"type":"start_thread","content":{"id":"c1","project":"p","environment":"worktree","kind":"plan","text":"Build it"}}` and parses back equal
- **WHEN** the test serializes a `command_result` with id "c1", `ok` true and thread "w:s", a project with id "p", name "P", both offers true and icon "abc", and an `image_request` for thread "" with a `project_icon` source for project "p" and icon "abc" at offset 0 and attempt 1
- **THEN** they are `{"type":"command_result","content":{"id":"c1","ok":true,"thread":"w:s"}}`, `{"id":"p","name":"P","offers_worktree":true,"offers_task_kind":true,"icon":"abc"}` and `{"type":"image_request","content":{"thread":"","image":{"type":"project_icon","content":{"project":"p","icon":"abc"}},"offset":0,"attempt":1}}`, and each parses back equal
- **AND** a project with both offers false and no icon is `{"id":"p","name":"P"}`, and a `command_result` with no thread is `{"type":"command_result","content":{"id":"c1","ok":false,"error":"No"}}`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol new_thread new_thread_messages_have_the_documented_json_and_older_json_is_unchanged`
