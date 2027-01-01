## ADDED Requirements

### Requirement: The desktop answers the phone's archive request

On `archive_request` the desktop SHALL send `archive_list` with the threads of its own Archived list that no other thread started, newest archive first, 100 at most. A task's `thread` SHALL be its `<workspace>:<session>` key, `project` the name of its project, and `epic` "<task id>: <title>" of the epic workflow that has the thread as a subtask lead.

#### Scenario: The request is answered over the phone view

- **WHEN** the phone view receives `archive_request`
- **THEN** it sends one `archive_list` with the archived threads

#### Scenario: The list stops at 100 threads

- **WHEN** 130 threads are archived one minute apart and the newest has a report without a measured size
- **THEN** the list holds the newest 100, and the first has the `summary` "11 h 48 min" and no `cleanup`

### Requirement: An archived task carries its closing report to the phone

For a thread with a task report, `summary` SHALL be the task's length, followed by " - " and its disk space when that was measured, `report` the lines of the closing note without their list marks, and `cleanup` the thread's cleanup answer when the report has one. A thread without a report SHALL have none of the three.

#### Scenario: Archived threads the user started, newest first, with their reports

- **WHEN** the state has an open thread, an archived plain thread, an archived subtask lead of the epic "TASK-20" "New look" with a report of 11 hours 48 minutes and 38.2 GB, and that lead's archived worker
- **THEN** the list holds the lead and then the plain thread, and neither the open thread nor the worker
- **AND** the lead has `epic` "TASK-20: New look", `summary` "11 h 48 min - 38 GB", the report's lines and its cleanup text
- **AND** the plain thread has only `thread`, `title`, `project` and `archived_at`
