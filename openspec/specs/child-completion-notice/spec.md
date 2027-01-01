# child-completion-notice Specification

## Purpose

Makes sure a parent thread always learns when a run it started in one of its child threads has ended, even when the child does not report back itself, so delegated work never stops without the parent knowing. A **notice** is the app's message to the parent about such a run. A notice is **owed** from the parent's request until it is delivered or dropped.

## Requirements

### Requirement: A parent is told when a run it started ends unreported

When a run that the parent started in a child (the `create_child_thread` brief or a `send_message_to_thread`) ends and the child sent the parent no message since that request, the app SHALL deliver one notice to the parent. It SHALL name the child's title, the child thread id that `list_threads` shows, the run's status and the child's final reply.

#### Scenario: The child ends without reporting

- **WHEN** a child's run that the parent asked for ends without a report
- **THEN** the parent gets one notice and, when idle, starts a run on it without user input

#### Scenario: The parent sends more work

- **WHEN** the parent sends the child more work, also in answer to its report, and that run ends without a report
- **THEN** the parent gets a notice for that run

### Requirement: A pause does not end a run

A run that a pause ended SHALL count as ended only when its continued run ends.

#### Scenario: A paused run continues

- **WHEN** a pause ends a child's run and it is later continued
- **THEN** the notice is delivered when the continued run ends

### Requirement: Runs the parent did not start send no notice

A child run started by anything other than its parent SHALL NOT produce a notice.

#### Scenario: The user writes in the child

- **WHEN** the user sends a message in the child thread and that run ends
- **THEN** the parent gets no notice

#### Scenario: A scheduled task runs in the child

- **WHEN** a scheduled task runs in the child thread and that run ends
- **THEN** the parent gets no notice

### Requirement: A child that reports itself gets no extra notice

When the child's `send_message_to_thread` to its parent, after the parent's request, is delivered by the time the call returns (status `sent` or `queued`), the app SHALL NOT add a notice when that run ends.

#### Scenario: A child reports

- **WHEN** a child sends its report and then ends its run
- **THEN** the parent holds the report and no notice

### Requirement: A report still on its way does not cancel the notice

A report that is still on its way when the call returns (status `waiting` or `starting`) SHALL NOT cancel the notice: the parent SHALL still get one notice when the run ends, even if the report also arrives.

#### Scenario: The parent is slow to start

- **WHEN** the report's call returns as `starting` and the report arrives later
- **THEN** the parent gets the report and one notice

### Requirement: The notice says how the run ended

The notice's status SHALL be `completed` when the run ended with a normal reply, `failed` when it ended with an error, `stopped` when it was cancelled while the notice was owed, `interrupted` when the app quit before the run ended, and `incomplete` otherwise.

#### Scenario: A run ends normally

- **WHEN** a run ends with a normal reply
- **THEN** the notice says `completed`

#### Scenario: A run ends with an error

- **WHEN** a run ends with an error, such as a refused model request
- **THEN** the notice says `failed`

#### Scenario: A run is cancelled

- **WHEN** a run is cancelled while its notice is owed, for example by a supervision stop
- **THEN** the notice says `stopped`

#### Scenario: The app quits during a run

- **WHEN** the app quits before the run ends
- **THEN** the notice says `interrupted`

#### Scenario: A reply is cut off

- **WHEN** a reply ends at the token limit
- **THEN** the notice says `incomplete`

### Requirement: A stop by the user or the parent sends no notice

A Stop on the child's top-level thread and `stop_child_thread` SHALL forget the owed notice, so the parent gets none.

#### Scenario: The parent stops its child

- **WHEN** a parent stops a child with `stop_child_thread`
- **THEN** it gets no notice for that run

### Requirement: The notice respects the parent's state

The app SHALL deliver the notice without changing the parent's composer draft. An idle parent SHALL start a run on it. A running parent SHALL get it as a steer (see `thread-messages`). An archived parent SHALL get no notice and SHALL stay archived.

#### Scenario: The parent is busy

- **WHEN** a child ends while its parent's run waits for a tool or a model reply
- **THEN** the parent gets the notice before its next model call

#### Scenario: The parent has a draft

- **WHEN** a notice reaches a parent with an unsent draft
- **THEN** the draft stays as it was

#### Scenario: The parent is archived

- **WHEN** the parent is archived while the child runs, and the run then ends
- **THEN** no notice arrives and the parent stays archived

### Requirement: One request produces at most one notice, also across restarts

The app SHALL remember across restarts which parent requests still owe a notice. A notice already delivered SHALL NOT be delivered again after a restart. A run that was still going when the app quit SHALL be reported after the next start with status `interrupted`.

#### Scenario: The app restarts after a notice

- **WHEN** the app restarts after a parent got a notice
- **THEN** the parent holds that one notice only

#### Scenario: A run was cut off by quitting

- **WHEN** the app starts again after it quit during a child's run
- **THEN** the parent gets one notice with status `interrupted`

### Requirement: A child that will run again is reported later

After a restart, an interrupted run of a child in a paused tree, or of a child that shows a card again, SHALL NOT be reported as interrupted. It SHALL be reported when its continued run, or the run the card's answer starts, ends.

#### Scenario: A child shows its card again

- **WHEN** an interrupted child shows a card again after the start and the answer's run then ends
- **THEN** the parent gets one notice, with that run's status and reply

### Requirement: A long final reply is shortened

When the child's final reply is longer than 4000 characters, the notice SHALL include only its first 4000 characters, followed by a line that tells the parent to use `read_thread` with the child thread id for the full reply.

#### Scenario: The reply fits

- **WHEN** the reply has at most 4000 characters
- **THEN** the notice holds all of it and no `read_thread` line

#### Scenario: The reply is longer

- **WHEN** the reply is longer than 4000 characters
- **THEN** the notice holds its first 4000 characters and the `read_thread` line

### Requirement: The notice is a thread message from the worker

The app SHALL deliver the notice as a thread message of kind run-ended, with the worker as its sender and the run's status recorded. Its content SHALL start with the origin header (see `same-project-threads`), then `[Worker run ended]` and the notice.

#### Scenario: The parent reads the notice

- **WHEN** the notice reaches the parent
- **THEN** it starts with the worker's origin header, and the parent's timeline shows a row that reads "Run ended: <status>"

### Requirement: A slow worker start is reported as delivered and keeps the notice

When the app stops waiting for an idle child's start while a delivery to it (a message or the brief) is still in progress, it SHALL NOT report the send as failed. The result SHALL have status `starting` and say the message was delivered, the worker is slow to start, the message must not be sent again, and a notice will follow.

#### Scenario: A worker starts slowly

- **WHEN** a child's start, also its first one, takes longer than the app waits and the child then runs
- **THEN** the call has no error, the child got the message once, and the parent gets one notice when the run ends, none before

### Requirement: A failed delivery leaves no notice owed

A delivery to a child that fails before the app stops waiting for the start SHALL be reported as an error and SHALL leave no notice owed.

#### Scenario: A send fails at once

- **WHEN** a delivery fails before the app stops waiting
- **THEN** the call fails with the error, and the parent gets no notice

### Requirement: A delivery that fails late ends with a failed notice

A delivery that fails after the app stopped waiting SHALL end with exactly one notice to the parent with status `failed`, and the child thread SHALL show the error.

#### Scenario: A delivery fails after a slow start

- **WHEN** a delivery reported as `starting` then fails
- **THEN** the parent gets one notice with status `failed`, the child shows the error, and no notice stays owed
