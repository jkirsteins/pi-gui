## MODIFIED Requirements

### Requirement: Peers agree on a protocol version in the handshake

Both sessions SHALL use the highest version in both peers' ranges. Ranges that do not overlap SHALL give both sides an incompatible-version result naming both ranges, open no session and use up no secret. The crate SHALL support versions 1 to 12. Each feature's first version is a `*_SINCE_VERSION` constant of the crate; the backlog messages need version 10, the New project messages need version 11 and the queue actions need version 12.

#### Scenario: Overlapping ranges agree on the highest common version

- **WHEN** a phone supporting versions 1 to 3 connects to a desktop supporting versions 2 to 4
- **AND** separately, a phone and a desktop that both use the crate's own supported range connect
- **AND** separately, a phone with the crate's own range connects to a desktop supporting versions 1 to 6, and another to a desktop supporting versions 1 to 5
- **THEN** both sessions of the first pair report version 3
- **AND** the crate's own supported range is 1 to 12, and both sessions of the second pair report version 12
- **AND** both sessions with the desktop supporting 1 to 6 report version 6, and both with the desktop supporting 1 to 5 report version 5
- **AND** the crate's `NEW_THREAD_SINCE_VERSION` is 4, its `PROJECT_ACTIONS_SINCE_VERSION` is 5, its `NEW_THREAD_OPTIONS_SINCE_VERSION` is 6, its `THREAD_MODEL_SINCE_VERSION` is 7, its `START_RETRY_SINCE_VERSION` is 8, its `ARCHIVE_SINCE_VERSION` is 9, its `BACKLOG_SINCE_VERSION` is 10, its `NEW_PROJECT_SINCE_VERSION` is 11 and its `QUEUE_SINCE_VERSION` is 12
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions overlapping_ranges_agree_on_the_highest_common_version`

#### Scenario: Disjoint ranges give an incompatible-version result naming both ranges

- **WHEN** a phone supporting versions 1 to 1 presents a valid pairing secret to a desktop supporting versions 2 to 3
- **THEN** the desktop's result is incompatible-version with its own range 2 to 3 and the phone's range 1 to 1, and the phone's result is incompatible-version with its own range 1 to 1 and the desktop's range 2 to 3
- **AND** no session opens, and the pairing secret can still be used afterwards
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions disjoint_ranges_give_incompatible_version_naming_both_ranges`

## ADDED Requirements

### Requirement: The envelope carries the open thread's queue and the queue actions

`StateSnapshot` SHALL have an optional `queue` list and `StateChange` an optional `queue` list of `QueuedMessage` items (`id`, `text`, `attachments`, `can_steer`, `can_edit`). `ThreadAction` SHALL have `steer_queued { message }`, `edit_queued { message, text }` and `remove_queued { message }`, sent in the existing `command` message. The actions need protocol version 12.

#### Scenario: The queue and the queue actions have the documented JSON

- **WHEN** the test serializes `steer_queued` for message "q1", `edit_queued` for "q1" with text "new" and `remove_queued` for "q1" as commands with id "c1" and thread "t", a snapshot with seq 1 and one queued message `{ id: "q1", text: "hi", attachments: 2, can_steer: true, can_edit: false }`, and a change with seq 2, base 1 and an empty queue, and parses each JSON back
- **THEN** the actions are `{"type":"steer_queued","content":{"message":"q1"}}`, `{"type":"edit_queued","content":{"message":"q1","text":"new"}}` and `{"type":"remove_queued","content":{"message":"q1"}}`
- **AND** the snapshot's `queue` is `[{"id":"q1","text":"hi","attachments":2,"can_steer":true}]`, and the change has `"queue":[]`
- **AND** each JSON parses back to an equal value
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol queue queue_and_queue_actions_have_the_documented_json`
