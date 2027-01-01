## ADDED Requirements

### Requirement: The Archive tab lists archived tasks

The app SHALL have an "Archive" tab after Backlog. Selecting it SHALL send `OpenArchive`, leaving it `CloseArchive`, and a pull to refresh `OpenArchive` again. A row SHALL show the title, the context line, and one line with the summary and the archive date, joined by " - ", or the date alone for a thread without a summary. The tab SHALL show the core's `unavailable` text in place of the list when it is set, and "Nothing is archived yet." for an empty list.

#### Scenario: The tab lists archived tasks

- **WHEN** the app is online with the fake desktop and the user taps the "Archive" tab
- **THEN** the row of the archived task "archived-1" has a line that starts with "11 h 48 min - 38 GB - ", and its context "project - TASK-20: New look" shows
- **AND** the row of "archived-2" has a line without " - "

### Requirement: An archived task opens its closing report

A tap on a row of the Archive tab SHALL open the task: under "Measured by the desktop" the report lines, and under "The thread's own account of its cleanup" the cleanup text when there is one. A thread without a report SHALL say "This thread has no closing report."

#### Scenario: A task with a report and a thread without one

- **WHEN** the Archive tab shows the fake desktop's tasks and the user taps "archived-1", goes back and taps "archived-2"
- **THEN** the first shows "Task closed after 11 h 48 min.", "Disk space freed: 38 GB" and the cleanup text "Deleted three simulators."
- **AND** the second shows "This thread has no closing report." and no cleanup text
