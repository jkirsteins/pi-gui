## ADDED Requirements

### Requirement: The core keeps the Archive tab

While the Archive tab is open, the core's view SHALL have `archive` with one row per task of the desktop's last `archive_list`, in its order. A row's context line SHALL be the project's name, and after " - " the epic for a subtask of one. `loading` SHALL be true only while a desktop that can answer has not answered yet. On `CloseArchive` the view SHALL have no `archive`, and a later `archive_list` SHALL open nothing.

#### Scenario: Opening the tab asks the desktop and shows its tasks

- **WHEN** a paired shell sends `OpenArchive`
- **THEN** the desktop receives `archive_request`, and the view's `archive` is loading with no rows
- **AND** after an `archive_list` with a subtask of the epic "TASK-20: New look" in project "game" and a plain thread, the rows are those two in order, with the contexts "game - TASK-20: New look" and "game", and `loading` is false
- **AND** after `CloseArchive` the view has no `archive`, also when another `archive_list` arrives

### Requirement: The core asks for the archive when the tab opens

On `OpenArchive` the core SHALL send `archive_request` when the session is online at protocol version 20 or later, also when the tab is already open, and it SHALL keep the rows it has until the answer comes. After a reconnect the core SHALL ask again when the tab is open.

#### Scenario: Opening the tab again asks again and keeps the rows

- **WHEN** the tab shows one row and the shell sends `OpenArchive` again
- **THEN** the desktop receives `archive_request`, and the view still has the one row and is not loading

### Requirement: An older desktop is not asked for the archive

When the session's protocol version is below 20, the core SHALL NOT send `archive_request`. The open tab's view SHALL have no rows, `loading` false, and `unavailable` set to "Update the desktop app on your Mac to see archived tasks here."

#### Scenario: A desktop at version 19

- **WHEN** a shell paired with a desktop that supports versions 1 to 19 sends `OpenArchive`
- **THEN** the desktop receives no `archive_request`
- **AND** the view's `archive` is not loading and its `unavailable` is "Update the desktop app on your Mac to see archived tasks here."
