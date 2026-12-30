## ADDED Requirements

### Requirement: Thread rows show the pause and offer the desktop's pause action

`ThreadIndicatorView` SHALL have `Pausing`, `Paused`, `PausedDisk` and `Resuming`. The order of the marks SHALL be the shared core's: a question is above the pause, and the pause is above the running mark. `ThreadRow` SHALL carry `pause_action`, which is the desktop's while the phone is online, its view is fresh and the session has protocol version 19 or higher, and no pause command of the thread waits; else none.

#### Scenario: Rows get the pause mark and the pause action

- **WHEN** the desktop sends the threads: R running, action `pause`; G running, `pausing`, no action; P `paused`, action `resume`; C `paused`, no action; D `paused_disk`, action `resume_anyway`; Q `paused`, `needs_you` true, action `resume`; and I idle with neither
- **THEN** the marks are R `Running`, G `Pausing`, P `Paused`, C `Paused`, D `PausedDisk`, Q `Waiting` and I `None`
- **AND** R offers Pause, P and Q Resume, D Resume anyway, and G, C and I nothing
- **WHEN** the phone is offline, its view is stale, or the session has version 18
- **THEN** no row offers a pause action, and a pause or a resume from the shell sends nothing

### Requirement: A pause or resume shows at once and gives way to the desktop's state

When the shell asks to pause or resume a thread that offers it, the core SHALL send one command with no question. From then the row SHALL offer no pause action. It SHALL show `Pausing` for a pause, by the same order of marks, and `Resuming` in place of its paused mark for a resume. This SHALL end when the desktop refuses, when the connection is lost, or when the desktop took the command and then sends another pause action for the thread or a fresh snapshot.

#### Scenario: A tapped pause shows Pausing until the desktop answers with its state

- **WHEN** the shell asks twice to pause R, which runs and offers Pause
- **THEN** the core sends one `pause` command, no question shows, and R shows `Pausing` and offers nothing
- **WHEN** the desktop answers ok, and then sends R with `paused` and the action `resume`
- **THEN** R shows `Pausing` after the answer, and `Paused` with Resume after the change
- **WHEN** the shell asks to pause R
- **THEN** the core sends nothing
- **WHEN** the shell asks to resume R
- **THEN** the core sends one `resume` command, and R shows `Resuming` and offers nothing until the desktop answers ok and sends R running with the action `pause`

### Requirement: A refused pause or resume shows in the project header

A refusal SHALL show as the error of the thread's project header until the next pause, resume or archive in that project. The core SHALL send nothing for an action that the row does not offer at that moment.

#### Scenario: A refused pause shows why, and a lost connection ends the early mark

- **WHEN** the shell asks to pause R, and the desktop refuses with "This thread cannot be paused now."
- **THEN** R shows `Running` and offers Pause, and the header of R's project shows that error
- **WHEN** the shell asks to pause R again
- **THEN** the error is gone and R shows `Pausing`
- **WHEN** the connection is lost before the answer, and the phone connects again and gets a snapshot with R running and the action `pause`
- **THEN** R shows `Running` and offers Pause, no error shows, and the core sent no other pause command

## MODIFIED Requirements

### Requirement: Rows and pills show the quiet mark after every higher mark

`ThreadIndicatorView` SHALL have `CiWaiting`, `CiWaitingRolledUp`, `Sleeping` and `SleepingRolledUp`. A row's indicator SHALL be, first match wins: `Waiting`, the pause mark, `Running`, `Ready`, `RunningRolledUp`, the quiet mark, `Failed`, `None`. A pill's SHALL be the same without the pause mark and `Ready`. `ThreadRow` and `PillView` SHALL carry `wakes_at` from the quiet mark. The stage badge and the folded project count SHALL not change.

#### Scenario: Rows get the quiet mark and higher marks win

- **WHEN** the desktop sends a snapshot with the threads: A stage "merge", quiet ci; B no stage, quiet ci rolled up; C stage "merge", quiet ci, `needs_you` true; D stage "merge", status Running, quiet ci; E stage "merge", `rolled_up_running` true, quiet ci rolled up; F stage "merge", no quiet mark; G quiet sleeping waking "2026-12-24T14:30:00.000Z"; H status Failed, quiet sleeping rolled up waking "2026-12-24T14:30:00.000Z"; J stage "ready", quiet sleeping; K `rolled_up_running` true, quiet sleeping
- **THEN** the row marks are: A `CiWaiting`, B `CiWaitingRolledUp`, C `Waiting`, D `Running`, E `RunningRolledUp`, F `None`, G `Sleeping`, H `SleepingRolledUp`, J `Ready`, K `RunningRolledUp`
- **AND** the snapshot carries no gate-wait facts: the desktop resolves that mark, and leaves `quiet_mark` out for a thread with it or with a pause (see the desktop-remote-api scenario)
- **AND** G's and H's rows have `wakes_at` "2026-12-24T14:30:00.000Z", and A's has none
- **AND** A's stage badge is "Merge" with the neutral tone

#### Scenario: Pills get the quiet mark and higher marks win

- **WHEN** the desktop sends a lead L with `task_threads`: L "Lead" quiet ci; B "PR Babysitter" quiet ci waking "2026-12-24T14:30:00.000Z"; I "Implementer" status Running, quiet sleeping; D "Designer" `needs_you` true, quiet sleeping; R "Reviewer" quiet sleeping waking "2026-12-24T14:30:00.000Z"; H "Check docs" `rolled_up_running` true, quiet ci; F "Fixer" status Failed, quiet sleeping
- **AND** the user opens L
- **THEN** the pill marks are: "Lead" `CiWaiting`, "PR Babysitter" `CiWaiting`, "Implementer" `Running`, "Designer" `Waiting`, "Reviewer" `Sleeping`, "Check docs" `RunningRolledUp`, "Fixer" `Sleeping`
- **AND** the "PR Babysitter" and "Reviewer" pills have `wakes_at` "2026-12-24T14:30:00.000Z"
