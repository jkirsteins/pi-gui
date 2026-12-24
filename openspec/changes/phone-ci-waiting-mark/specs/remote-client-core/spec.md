## ADDED Requirements

### Requirement: A thread row shows the CI mark after every higher mark

`ThreadIndicatorView` SHALL have two more variants: `CiWaiting` and `CiWaitingRolledUp`. A thread row's indicator SHALL be, first match wins: `Waiting` (needs you), `Running`, `Ready`, `RunningRolledUp`, `CiWaiting` (`ci_waiting` is `own`), `CiWaitingRolledUp` (`ci_waiting` is `rolled_up`), `Failed`, `None`. The stage badge SHALL not change. Pill indicators SHALL not change.

#### Scenario: ci_waiting rows get the CI mark and higher marks win

- **WHEN** the desktop sends a snapshot with the threads: A stage "merge", `ci_waiting` `Own`; B no stage, `ci_waiting` `RolledUp`; C stage "merge", `ci_waiting` `Own`, `needs_you` true; D stage "merge", status Running, `ci_waiting` `Own`; E stage "merge", `rolled_up_running` true, `ci_waiting` `RolledUp`; F stage "merge", no `ci_waiting`
- **THEN** the row marks are: A `CiWaiting`, B `CiWaitingRolledUp`, C `Waiting`, D `Running`, E `RunningRolledUp`, F `None`
- **AND** A's stage badge is "Merge" with the neutral tone
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror ci_waiting_rows_get_the_ci_mark_and_higher_marks_win`
