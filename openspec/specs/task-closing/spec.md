# task-closing Specification

## Purpose

Lets the thread that ran a task stop what the task started outside its folders, such as simulators, servers and containers, before pi-gui removes those folders. pi-gui itself holds no knowledge about any project's tools.

## Requirements

### Requirement: A thread that owns task folders gets a closing turn before it is archived

When a thread that owns a recorded worktree is archived, by any way of archiving, pi-gui SHALL first stop every run of the threads that are archived with it, then send that thread one message of its own and let the thread take one turn, and only then archive the threads and remove the folders.

#### Scenario: Archiving a task gives its thread one turn while its folders still exist

- **WHEN** a thread is started in a new worktree, its first turn ends, and the user archives the thread
- **THEN** the thread gets a message that starts with "pi-gui is archiving this task", with a line `- <worktree folder>` and a line for its scratch folder
- **AND** a command the thread runs in that turn runs in the worktree folder, which still exists
- **AND** the thread takes exactly one turn after the message
- **AND** afterwards the worktree folder no longer exists

### Requirement: The closing message limits what the thread may touch

The closing message SHALL name the worktree folder and its scratch folder, ask the thread to stop or delete what the task started outside them, and limit it to things it can tie to those folders. It SHALL tell the thread to start no thread, ask no question and change no file in the folders, and say how long it has.

#### Scenario: The message names the folders, the limit on what to touch and the time

- **WHEN** the closing message is built for the folders `/d/worktrees/p/a` and `/d/scratch/p/a` with a limit of 180 seconds
- **THEN** it contains the lines `- /d/worktrees/p/a` and `- /d/scratch/p/a`, the sentence "Touch a thing only when you can tie it to this task's folders", and "You have about 3 minutes."

### Requirement: The closing turn cannot hold up the archive

The closing turn SHALL have a time limit of 5 minutes. When the limit passes, pi-gui SHALL stop the turn and archive. A thread that cannot start a turn now (its tree is paused, it is stopped for billing, or it shows a card again), a thread whose run does not stop, and a message that cannot be sent SHALL lead to an archive without a closing turn. No failure of the closing turn SHALL fail the archive.

#### Scenario: A closing turn that does not end is stopped

- **WHEN** a thread is started in a new worktree, the model does not answer the closing message, and the user archives the thread with the time limit set to 3 seconds
- **THEN** the worktree folder no longer exists within 30 seconds
- **AND** the model was asked once after the closing message

#### Scenario: A thread that cannot take a turn is archived without one

- **WHEN** the closing turn is asked for a paused thread, for a thread that keeps running, and for a thread whose message cannot be sent
- **THEN** no message is sent in the first two cases, and in every case the step ends without an error

### Requirement: A thread without task folders gets no closing turn

A thread that owns no recorded worktree SHALL be archived without a closing turn.

#### Scenario: A thread in the project's own folder is archived at once

- **WHEN** a thread is started in the project's own folder, its first turn ends, and the user archives it
- **THEN** the thread is archived and the model was not asked again

### Requirement: A thread gets one closing turn

A thread SHALL get at most one closing message while the app runs, however often and by whatever way its archive is asked for. A request that arrives while the turn is going SHALL wait for that turn and send nothing. A thread that got no message, because it could not take a turn, MAY get its closing turn at a later archive.

#### Scenario: Two requests send one message

- **WHEN** the closing turn of a thread is asked for twice before it ends, and once more after it ended
- **THEN** the thread got one closing message

#### Scenario: A thread that could not take a turn gets it later

- **WHEN** the closing turn is asked for a paused thread, and again after the thread is no longer paused
- **THEN** the first request sends nothing and the second sends the closing message

### Requirement: The epic workflow's loop does not wait for a closing turn

When the epic workflow's loop finds a finished lead that owns task folders and has had no closing turn, it SHALL start that turn and go on with its pass without archiving the lead. A later pass, after the turn ended, SHALL archive the lead and record it as archived. A lead that the loop closes because its workflow thread was archived while the lead was created SHALL be archived in the same pass, after its closing turn.

#### Scenario: A later pass archives the lead

- **WHEN** the loop runs for a workflow with a finished lead whose closing turn is still going
- **THEN** the pass asks for the closing turn once, does not archive the lead and does not record it as archived
- **AND** the next pass after the turn ended archives the lead and records it as archived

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
