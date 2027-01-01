# child-restart-status Specification

## Purpose

What pi-gui says about a child thread after an app restart: whether it started its work, and what happens to its supervision loop. A child's saved evidence can hold a saved sign that the child replied or ran a command.

## Requirements

### Requirement: A child keeps its started state across a restart

pi-gui SHALL treat a child as started when its loaded transcript has a worker reply, or when its saved evidence has a sign that the child replied or ran a command (source `worker-reported` or `command`). The record that the child was created SHALL NOT count.

#### Scenario: The child replied or ran a command before the restart

- **WHEN** the transcript of a child is not loaded after a restart and a saved sign says it replied or ran a command
- **THEN** the child is started

#### Scenario: The child never started

- **WHEN** the saved evidence of a child holds only the record that it was created and its transcript has no worker reply
- **THEN** the child is not started

### Requirement: The status of an idle child says whether it started

An idle started child SHALL have the status `complete`, also when its transcript is not loaded. An idle child that did not start SHALL have the status `queued`. `list_threads` and the busy check of `archive_child_threads` SHALL use this status.

#### Scenario: A finished child is listed after a restart

- **WHEN** the parent calls `list_threads` for an idle started child that was saved as `queued`
- **THEN** the child is listed as `complete`

#### Scenario: A child that never started is listed after a restart

- **WHEN** the parent calls `list_threads` for an idle child that did not start
- **THEN** the child is listed as `queued`

#### Scenario: A finished child is archived after a restart

- **WHEN** the parent archives an idle started child whose transcript stays empty after its session opens
- **THEN** the child is archived and is not skipped as not started

### Requirement: An archived child's supervision loop stops

When a child's session is archived, pi-gui SHALL stop its supervision loop: status `stopped`, gate `stop`, no next run, reason "Child thread archived.". A loop that is already stopped SHALL stay unchanged.

#### Scenario: A saved loop belongs to an archived child

- **WHEN** the app starts with an archived child whose loop is saved as monitoring, whether or not the child ever started
- **THEN** the loop is stopped and has no next run

### Requirement: An idle started child waits to be woken

An idle started child that is not archived SHALL get the `wake` gate with no next run.

#### Scenario: A saved loop belongs to a finished child

- **WHEN** the app starts with a finished, not archived child whose loop is saved as monitoring and overdue
- **THEN** the loop has the `wake` gate and no next run

### Requirement: Settling a child's loop tells the parent nothing

Stopping a loop or putting it on the `wake` gate when pi-gui settles it SHALL send no message to the parent.

#### Scenario: Loops are settled at start

- **WHEN** the app starts, settles saved loops and the supervision check runs
- **THEN** the parent gets no message
