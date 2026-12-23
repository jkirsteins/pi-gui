## MODIFIED Requirements

### Requirement: Peers agree on a protocol version in the handshake

Both sessions SHALL use the highest version in both peers' ranges. Ranges that do not overlap SHALL give both sides an incompatible-version result naming both ranges, open no session and use up no secret. The crate SHALL support versions 1 to 8. Images need version 2, uploads 3, `start_thread` and project icons 4, project header actions and scripts 5, New thread options and start uploads 6, thread model options and picks 7, and answering a repeated start id with the first answer 8.

#### Scenario: Overlapping ranges agree on the highest common version

- **WHEN** a phone supporting versions 1 to 3 connects to a desktop supporting versions 2 to 4
- **AND** separately, a phone and a desktop that both use the crate's own supported range connect
- **AND** separately, a phone with the crate's own range connects to a desktop supporting versions 1 to 6, and another to a desktop supporting versions 1 to 5
- **THEN** both sessions of the first pair report version 3
- **AND** the crate's own supported range is 1 to 8, and both sessions of the second pair report version 8
- **AND** both sessions with the desktop supporting 1 to 6 report version 6, and both with the desktop supporting 1 to 5 report version 5
- **AND** the crate's `NEW_THREAD_SINCE_VERSION` is 4, its `PROJECT_ACTIONS_SINCE_VERSION` is 5, its `NEW_THREAD_OPTIONS_SINCE_VERSION` is 6, its `THREAD_MODEL_SINCE_VERSION` is 7 and its `START_RETRY_SINCE_VERSION` is 8
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions overlapping_ranges_agree_on_the_highest_common_version`

#### Scenario: Disjoint ranges give an incompatible-version result naming both ranges

- **WHEN** a phone supporting versions 1 to 1 presents a valid pairing secret to a desktop supporting versions 2 to 3
- **THEN** the desktop's result is incompatible-version with its own range 2 to 3 and the phone's range 1 to 1, and the phone's result is incompatible-version with its own range 1 to 1 and the desktop's range 2 to 3
- **AND** no session opens, and the pairing secret can still be used afterwards
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions disjoint_ranges_give_incompatible_version_naming_both_ranges`
