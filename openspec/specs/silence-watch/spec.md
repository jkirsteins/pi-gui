# silence-watch Specification

## Purpose

Notices when the work of a task goes silent, asks the thread that leads it to check, and tells the user when that does not help.

## Requirements

### Requirement: Only a thread's own entries count as activity

The app SHALL take a thread's last activity from its session file: the timestamp of the newest entry that is a message with the role `assistant` or `toolResult`. Any other entry, a thread's running status and an open tool call SHALL NOT count.

#### Scenario: The last own entry is found behind entries that others wrote

- **WHEN** the reader gets a session file with an assistant message at 10:00, a tool result of 200 KB at 10:05, and after it a thread message, a user message, a `usage` entry and a half-written last line, all later than 10:05; a file with only a user message; and a path that does not exist
- **THEN** it returns 10:05 for the first file, and no time for the other two

### Requirement: A silent workflow subtask is reported to the workflow thread

The app SHALL watch each workflow subtask with the status "running" as one group: its lead and every unarchived worker and helper under it. When no thread of the group has written for 45 minutes, the app SHALL send one message to the workflow thread. The silence SHALL NOT start before the app first saw the subtask running.

#### Scenario: A subtask is silent only when its whole group is

- **WHEN** the watch checks every minute with a fake clock, and subtask TASK-2 has a lead and an implementer: the lead last writes at minute 0, the implementer last writes at minute 30, both show as running all the time, and an archived helper of the lead writes at minute 40; and subtasks TASK-3 (merged), TASK-4 (failed) and TASK-5 (skipped) have leads that show as running and never write
- **THEN** no message is sent up to minute 74, one message about TASK-2 goes to the workflow thread at minute 75, no message goes to the lead of TASK-2, and none is about TASK-3, TASK-4 or TASK-5

### Requirement: A silent worker of a regular task is reported to the task's lead

In a task that is not a workflow subtask, the app SHALL watch each unarchived worker and helper that is in the middle of its work: it shows as running, or its parent is still owed its report. When such a thread has written nothing for 45 minutes, the app SHALL send one message to the task's lead. The silence SHALL NOT start before the app first saw the thread in the middle of its work. The app SHALL NOT watch the lead.

#### Scenario: A stuck worker is reported, and an idle worker and the lead are not

- **WHEN** the watch checks every minute with a fake clock, and a regular task has a running lead, a running implementer, an idle reviewer whose report is still owed, an idle designer that owes nothing, and an archived helper that shows as running; the designer and the implementer last wrote 3 hours before minute 0, and none of them writes after minute 0
- **THEN** nothing is sent up to minute 44, at minute 45 the lead gets one message about the implementer and one about the reviewer, and no message is about the designer, the helper or the lead

### Requirement: Work that waits on purpose is not reported

The app SHALL send nothing about work that waits: a watched thread has an open card, waits for an MCP server or is in a paused tree, or the task's lead has an entry in the merge queue that is not at the step "fixing". For a workflow subtask, one such thread in the group is enough. When the wait ends, a new silent period SHALL start at that time.

#### Scenario: Each kind of wait keeps the watch quiet

- **WHEN** the watch checks every minute with a fake clock, for a workflow subtask and for a regular worker that write nothing, once for each wait: an open card, an MCP wait, a pause, and a merge queue entry at the step "checks"; each wait lasts from minute 10 to minute 200; and once more with a merge queue entry at the step "fixing" for the whole time
- **THEN** for each of the four waits nothing is sent up to minute 244 and one message is sent at minute 245, and for the step "fixing" one message is sent at minute 45

### Requirement: Two messages, then the user is told once

In one silent period the app SHALL send at most 2 messages, 45 minutes apart. When 45 more minutes pass with no activity, it SHALL notify the user once and mark the task as stalled. An own entry of a watched thread SHALL end the period and clear the count and the mark. Work that is no longer watched SHALL lose its mark. A message from the user to the recipient SHALL change nothing. A message whose delivery fails SHALL count as sent.

#### Scenario: The count runs up, stops, and starts again after activity

- **WHEN** the watch checks every minute with a fake clock, a regular worker shows as running and writes nothing from minute 0, the first delivery fails, the user writes to the lead at minute 60, and the worker writes one entry at minute 300 and nothing after it
- **THEN** messages are sent at minutes 45 and 90 only, the user is notified at minute 135 only, the lead is marked as stalled from minute 135 up to the check after minute 300, and the next message is sent at minute 345

#### Scenario: Work that ends loses its stalled mark

- **WHEN** a workflow subtask and a regular worker are both marked as stalled, and then the subtask becomes "merged" and the worker becomes idle and owes nothing; and once more from the same start, when both leads are archived instead
- **THEN** in both cases neither task is marked as stalled after the next check

### Requirement: A restart neither repeats a message nor loses a silent period

The app SHALL save each watched silent period, its message count and its stalled mark, and SHALL save the count before it sends and the mark before it notifies. The first check SHALL come 10 minutes after the app starts, and 10 minutes after the Mac wakes from sleep, so that threads that go on by themselves can write first.

#### Scenario: The watch goes on after a restart

- **WHEN** a workflow subtask is silent from minute 0; the app stops at minute 50, after the first message, and starts again at minute 60; it stops at minute 140, after the second message and the notification, and starts again at minute 200
- **THEN** the second message is sent at minute 90, the user is notified at minute 135, the task is marked as stalled at once after the second start, and nothing more is sent up to minute 400

#### Scenario: Threads that go on by themselves get time after a start or a sleep

- **WHEN** a workflow subtask last wrote at minute 0, no check runs between minute 20 and minute 100, and checks then run every minute; once with a new watch on the same saved file, and once with the same watch
- **THEN** in both cases nothing is sent up to minute 109 and one message is sent at minute 110; and when the lead writes at minute 105, nothing is sent at minute 110

### Requirement: One failing part does not stop the watch

The watch SHALL go on with all work, and with the later steps for the same work, when a delivery does not end, when a thread's file cannot be read, or when its own file cannot be saved. A thread whose file cannot be read SHALL count as a thread with no known entry. When a save fails, the message or notification SHALL still go out, and the next check SHALL save again.

#### Scenario: One failing part does not stop the watch

- **WHEN** the watch checks every minute with a fake clock, a workflow subtask and a regular worker are silent from minute 0, no delivery to the workflow thread ever ends, the file of the subtask's lead can never be read, and every save at the minutes 45 and 135 fails; and the app then starts again at minute 200 on the same saved file
- **THEN** the workflow thread and the regular lead each get messages at the minutes 45 and 90 only, the user is notified once about each of the two at minute 135, both are marked as stalled at once after the restart, and nothing more is sent up to minute 400

### Requirement: The message tells the recipient to judge for itself

The message SHALL name the silent work, each thread with its id and when it last wrote. It SHALL say that this may be a false alarm, that the recipient must check the threads and their last step itself, and that it must do nothing when the work is moving. The standing instructions of a task lead and of a workflow thread SHALL say the same.

#### Scenario: The message and both instructions ask for a check

- **WHEN** the message text is built for a subtask "TASK-2" whose lead last wrote 50 minutes ago and whose implementer never wrote, and the lead's prompt and the workflow thread's instructions are read
- **THEN** the message contains "TASK-2", both threads' labels and ids, "50 minutes ago" and "has not written yet"; and the message, the lead's prompt and the workflow instructions each contain "may be a false alarm", "read_thread" and "do nothing"

### Requirement: The running app reports and marks silent work

In the running app the message SHALL arrive as a thread message from pi-gui, SHALL start a run when the recipient is idle, and SHALL leave the recipient's composer draft alone.

#### Scenario: A worker stuck in a command is reported in the running app

- **WHEN** in the desktop app an idle lead has the draft "half a thought", its helper runs a bash command that does not end, another thread is selected, and the check is run for every minute of the next 150 minutes through the test hook; and then the command ends, the helper's run ends and the check is run once more
- **THEN** the lead's transcript holds two messages from pi-gui that name the helper, the lead has answered with a run, its draft is still "half a thought", the notification log holds exactly one entry with "Task stalled", and the lead's row has `data-sidebar-indicator="stalled"`; and after the last check the row has no stalled mark

#### Scenario: A silent workflow subtask is reported in the running app

- **WHEN** in the desktop app a workflow runs the subtask TASK-1.2, whose lead has an open card, another thread is selected, and the check is run for every minute of the next 200 minutes through the test hook; and then the user answers the card, the lead's run ends, the other thread is selected again, and the check is run for every minute of the 150 minutes after that
- **THEN** after the first 200 minutes the workflow thread has no silence message; after the next 150 minutes the workflow thread's transcript holds two messages from pi-gui that name TASK-1.2 and its lead and say when the lead last wrote, the lead's transcript holds none, the notification log holds exactly one entry with "Task stalled" and its thread is the workflow thread, and the lead's row has `data-sidebar-indicator="stalled"`
