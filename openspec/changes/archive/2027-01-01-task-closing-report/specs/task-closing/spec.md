## ADDED Requirements

### Requirement: The app records the stages of a task

When the task state of a recorded worktree changes to a stage that is not the last one recorded for it, pi-gui SHALL add that stage and the time to the worktree's record in `tracked-worktrees.json`. It SHALL record nothing for a folder that has no record or whose owner is archived.

#### Scenario: A stage is recorded once per change and kept over a restart

- **WHEN** the stage of a recorded worktree is reported as discuss, discuss again, then build, and a stage is reported for a folder without a record
- **THEN** the worktree's record holds the stages discuss and build, each with its time
- **AND** a tracker that reads the file again holds the same stages

### Requirement: A task that closes gets a report

When a thread that owns task folders is archived, pi-gui SHALL write a report once, after the closing turn and before the folders are removed: a note at the end of the thread, and a record in `task-reports.json`. A failure to write the report SHALL NOT fail the archive.

#### Scenario: A closed task leaves a note and a record

- **WHEN** a thread is started in a new worktree, answers the closing message with "Stopped the dev server.", and is archived
- **THEN** `task-reports.json` holds one report for that thread with the project's folder name, 1 thread, the cleanup text "Stopped the dev server." and a close time after its start time
- **AND** on macOS the report holds the bytes of the task's folders
- **AND** the thread's session holds a note that starts with "Task closed after" and has a line "- Disk space freed: ", after the thread's own answer

### Requirement: The report holds what the app measured

The report SHALL hold the time from the worktree's creation to the close, the clock time per stage, the models of the task's threads that the app knows and the number of threads, and the bytes of the task's folders when they keep a running total. The record SHALL also hold the thread's answer to the closing message, word for word. The note SHALL hold only what the app measured.

#### Scenario: The note gives the time, the stages, the models and the space

- **WHEN** the note is written for a task of 11 hours 48 minutes with 90 minutes in discuss and 215 in build, the models `claude-opus-5-6` and `claude-sonnet-5-6` in 4 threads, and 38.2 GB
- **THEN** it reads "Task closed after 11 h 48 min.", "- Time per stage, by the clock and with waiting: discuss 1 h 30 min, build 3 h 35 min", "- Models: claude-opus-5-6, claude-sonnet-5-6, in 4 threads" and "- Disk space freed: 38 GB", one per line
- **AND** for a task with no recorded stages, no known model and no measured size it reads "Task closed after 11 h 48 min." and "- Disk space freed: not measured"

### Requirement: Stage times are given only for a whole record

The time of a stage SHALL run from its start to the start of the next stage, and for the last stage to the close. A stage entered more than once SHALL count once, with the sum of its times, in the order first entered. When the first recorded stage starts more than 15 minutes after the worktree was created, the report SHALL hold no stage times.

#### Scenario: A stage entered twice counts once

- **WHEN** the recorded stages are build at minute 0, review at 60, build at 70 and review at 100, and the task closes at minute 105
- **THEN** the stage times are build 90 minutes and review 15 minutes

#### Scenario: A record that starts late gives no stage times

- **WHEN** the only recorded stage starts 120 minutes after the worktree was created
- **THEN** the report holds no stage times

#### Scenario: A finished lead's report has the stages the app saw

- **WHEN** an epic workflow's lead, started in a new worktree, reaches the stage done and the workflow archives it
- **THEN** the lead's report holds the stages discuss and done
