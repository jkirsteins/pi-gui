## ADDED Requirements

### Requirement: Rows and pills show the quiet mark after every higher mark

`ThreadIndicatorView` SHALL have `CiWaiting`, `CiWaitingRolledUp`, `Sleeping` and `SleepingRolledUp`. A row's indicator SHALL be, first match wins: `Waiting`, `Running`, `Ready`, `RunningRolledUp`, the quiet mark, `Failed`, `None`. A pill's SHALL be the same without `Ready`. `ThreadRow` and `PillView` SHALL carry `wakes_at` from the quiet mark. The stage badge and the folded project count SHALL not change.

#### Scenario: Rows get the quiet mark and higher marks win

- **WHEN** the desktop sends a snapshot with the threads: A stage "merge", quiet ci; B no stage, quiet ci rolled up; C stage "merge", quiet ci, `needs_you` true; D stage "merge", status Running, quiet ci; E stage "merge", `rolled_up_running` true, quiet ci rolled up; F stage "merge", no quiet mark; G quiet sleeping waking "2026-12-24T14:30:00.000Z"; H status Failed, quiet sleeping rolled up waking "2026-12-24T14:30:00.000Z"; J stage "ready", quiet sleeping; K `rolled_up_running` true, quiet sleeping
- **THEN** the row marks are: A `CiWaiting`, B `CiWaitingRolledUp`, C `Waiting`, D `Running`, E `RunningRolledUp`, F `None`, G `Sleeping`, H `SleepingRolledUp`, J `Ready`, K `RunningRolledUp`
- **AND** the snapshot carries no pause or gate-wait facts: the desktop resolves those marks and leaves `quiet_mark` out (see the desktop-remote-api scenario)
- **AND** G's and H's rows have `wakes_at` "2026-12-24T14:30:00.000Z", and A's has none
- **AND** A's stage badge is "Merge" with the neutral tone
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror quiet_mark_rows_get_their_mark_and_higher_marks_win`

#### Scenario: Pills get the quiet mark and higher marks win

- **WHEN** the desktop sends a lead L with `task_threads`: L "Lead" quiet ci; B "PR Babysitter" quiet ci waking "2026-12-24T14:30:00.000Z"; I "Implementer" status Running, quiet sleeping; D "Designer" `needs_you` true, quiet sleeping; R "Reviewer" quiet sleeping waking "2026-12-24T14:30:00.000Z"; H "Check docs" `rolled_up_running` true, quiet ci; F "Fixer" status Failed, quiet sleeping
- **AND** the user opens L
- **THEN** the pill marks are: "Lead" `CiWaiting`, "PR Babysitter" `CiWaiting`, "Implementer" `Running`, "Designer" `Waiting`, "Reviewer" `Sleeping`, "Check docs" `RunningRolledUp`, "Fixer" `Sleeping`
- **AND** the "PR Babysitter" and "Reviewer" pills have `wakes_at` "2026-12-24T14:30:00.000Z"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core task_threads pills_get_the_quiet_mark_and_higher_marks_win`
