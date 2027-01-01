# silence-watch Specification

## Purpose

Notices when the work of a task goes silent, asks the thread that leads it to check, and tells the user when that does not help. A thread's **own entry** is a session entry that counts as activity. **Watched work** is a workflow subtask or a worker or helper that the watch follows.

## Requirements

### Requirement: Only a thread's own entries count as activity

The app SHALL take a thread's last activity from its session file: the time of the newest entry that is a message with the role `assistant` or `toolResult`. Any other entry, a thread's running status and an open tool call SHALL NOT count. A last line that is only half written SHALL be skipped.

#### Scenario: Others wrote after the thread

- **WHEN** a thread message, a user message or another entry follows the newest own entry
- **THEN** the last activity is the time of the own entry

#### Scenario: There is no own entry

- **WHEN** a session file holds no own entry or does not exist
- **THEN** the thread has no known activity

### Requirement: A silent workflow subtask is reported to the workflow thread

The app SHALL watch each workflow subtask with the status "running" as one group: its lead and every unarchived worker and helper under it. When no thread of the group has written for 45 minutes, the app SHALL send one message to the workflow thread, and none to the lead. The silence SHALL NOT start before the app first saw the subtask running.

#### Scenario: One thread of the group still writes

- **WHEN** one thread of a running subtask wrote less than 45 minutes ago
- **THEN** nothing is sent

#### Scenario: The whole group is silent

- **WHEN** no thread of the group has written for 45 minutes, also when the threads show as running
- **THEN** the workflow thread gets one message about the subtask

#### Scenario: A subtask is not running

- **WHEN** a subtask is merged, failed or skipped
- **THEN** nothing is sent about it

### Requirement: A silent worker of a regular task is reported to the task's lead

In a task that is not a workflow subtask, the app SHALL watch each unarchived worker and helper in the middle of its work: it shows as running, or its parent is still owed its report. After 45 minutes without an own entry the app SHALL send one message to the task's lead. The silence SHALL NOT start before the app first saw it in the middle of its work.

#### Scenario: A stuck or unreported worker

- **WHEN** a worker or helper that runs, or still owes its report, writes nothing for 45 minutes
- **THEN** the lead gets one message about it

#### Scenario: A worker that is done, or archived

- **WHEN** a worker or helper is idle and owes nothing, or is archived
- **THEN** nothing is sent about it

### Requirement: The lead of a regular task is not watched

The app SHALL NOT watch the lead of a task that is not a workflow subtask.

#### Scenario: Only the lead is silent

- **WHEN** a regular task's lead writes nothing for a long time
- **THEN** nothing is sent about it

### Requirement: Work that waits on purpose is not reported

The app SHALL send nothing about work that waits: a watched thread has an open card, waits for an MCP server or is in a paused tree, or the task's lead has a merge queue entry that is not at the step "fixing". For a workflow subtask, one such thread in the group is enough. When the wait ends, a new silent period SHALL start at that time.

#### Scenario: The work waits

- **WHEN** watched work waits for one or more of these reasons, and then writes nothing for 45 minutes with none of them left
- **THEN** nothing is sent during the wait, and one message is sent after those 45 minutes

#### Scenario: The merge queue entry is at "fixing"

- **WHEN** the lead's merge queue entry is at the step "fixing", the work has no other reason to wait, and its silent period reaches 45 minutes
- **THEN** one message is sent

### Requirement: Two messages, then the user is told once

In one silent period the app SHALL send at most 2 messages, 45 minutes apart. When 45 more minutes pass with no activity, it SHALL notify the user once and mark the task as stalled. A message from the user to the recipient SHALL change nothing. A message whose delivery fails SHALL count as sent.

#### Scenario: The silence goes on

- **WHEN** work stays silent
- **THEN** messages go out at 45 and 90 minutes and the user is notified at 135 minutes, and nothing more

### Requirement: Activity ends a silent period

An own entry of a watched thread SHALL end the silent period and clear the message count and the stalled mark. Work that is no longer watched SHALL lose its mark.

#### Scenario: A silent thread writes

- **WHEN** a watched thread writes an own entry
- **THEN** the mark goes away, and the next message can come 45 minutes later

#### Scenario: Marked work ends

- **WHEN** a marked subtask is merged, a marked worker becomes idle and owes nothing, or the leads are archived
- **THEN** the task is no longer marked

### Requirement: A restart neither repeats a message nor loses a silent period

The app SHALL save each watched silent period, its message count and its stalled mark. It SHALL save the count before it sends and the mark before it notifies.

#### Scenario: The app restarts during a silent period

- **WHEN** the app is closed and started again
- **THEN** the messages and the notification already given are not repeated, the next one is due at its old time or at the first check after the start, and a stalled mark shows at once

### Requirement: The first check waits after a start or a wake

The first check SHALL come 10 minutes after the app starts, and 10 minutes after the Mac wakes from sleep, so that threads that go on by themselves can write first.

#### Scenario: The Mac wakes after a long sleep

- **WHEN** work is overdue at a start or a wake
- **THEN** nothing is sent for 10 minutes, and a thread that writes in that time gets no message sent about it

### Requirement: One failing part does not stop the watch

The watch SHALL go on with all work, and with the later steps for the same work, when a delivery does not end, a thread's file cannot be read or its own file cannot be saved. An unreadable thread file SHALL count as no known entry. When a save fails, the message or notification SHALL still go out, and the next check SHALL save again.

#### Scenario: A delivery, a read and a save fail

- **WHEN** a delivery never ends, a file cannot be read and a save fails
- **THEN** all other work is still watched, and the messages and notifications still go out

### Requirement: The message tells the recipient to judge for itself

The message SHALL name the silent work and each thread with its id and when it last wrote, or that it has not written yet. It SHALL say that this may be a false alarm, that the recipient must check the threads and their last step itself, and that it must do nothing when the work is moving.

#### Scenario: The recipient reads the message

- **WHEN** a silence message is sent
- **THEN** it names the threads, says it may be a false alarm, names `read_thread` and says to do nothing when the work moves

### Requirement: The standing instructions explain the silence message

The standing instructions of a task lead and of a workflow thread SHALL say what the message says: it may be a false alarm, check with `read_thread`, and do nothing when the work is moving.

#### Scenario: A lead or workflow thread starts

- **WHEN** its instructions are given
- **THEN** they hold these three points

### Requirement: The running app delivers the silence message

The message SHALL arrive as a thread message from pi-gui, SHALL start a run when the recipient is idle, and SHALL leave its composer draft alone.

#### Scenario: A worker is stuck in a command

- **WHEN** the lead is idle with a draft while its helper's command does not end
- **THEN** the lead gets the messages and answers them, and keeps its draft

### Requirement: The user is told about a stalled task

The notification SHALL start with "Task stalled" and belong to the recipient thread, and the sidebar SHALL mark the lead's row as stalled.

#### Scenario: A subtask stalls

- **WHEN** a workflow subtask reaches the notification
- **THEN** one "Task stalled" notification points to the workflow thread, and the subtask lead's row shows the stalled mark
