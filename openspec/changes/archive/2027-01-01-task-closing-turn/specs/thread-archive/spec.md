## MODIFIED Requirements

### Requirement: Archiving stops the thread's work

When the user archives a thread, directly or because an ancestor was archived, the system SHALL stop a run in progress in that thread, drop its queued messages so none is delivered afterwards, and delete its scheduled tasks as the requirement "Archiving deletes the thread's scheduled tasks" says, in the same action. The one turn that follows the stop is the closing turn of a thread that owns task folders, as the `task-closing` capability says; nothing else runs in the thread.

#### Scenario: Parent archived while its child is busy

- **WHEN** the user archives a parent thread while its child thread is mid-turn, has a queued follow-up message, and is the target of an active scheduled task
- **THEN** the child is archived and idle, the queued follow-up is never delivered to it, and the scheduled task no longer exists in the app state or in `scheduled-tasks.json`
