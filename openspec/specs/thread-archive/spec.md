# thread-archive Specification

## Purpose

Makes archiving a thread mean that nothing in it keeps going: no run, no queued message and no scheduled wake-up, so an archived thread cannot act or fail behind the user's back.

## Requirements

### Requirement: Archiving stops the thread's work

When the user archives a thread, directly or because an ancestor was archived, the system SHALL stop a run in progress in that thread, drop its queued messages so none is delivered afterwards, and delete its scheduled tasks as the requirement "Archiving deletes the thread's scheduled tasks" says, in the same action. The one turn that follows the stop is the closing turn of a thread that owns task folders, as the `task-closing` capability says; nothing else runs in the thread.

#### Scenario: Parent archived while its child is busy

- **WHEN** the user archives a parent thread while its child thread is mid-turn, has a queued follow-up message, and is the target of an active scheduled task
- **THEN** the child is archived and idle, the queued follow-up is never delivered to it, and the scheduled task no longer exists in the app state or in `scheduled-tasks.json`

### Requirement: Unarchiving does not restart scheduled tasks

The system SHALL bring back no scheduled task when a thread is unarchived. The tasks deleted when it was archived stay deleted.

#### Scenario: Unarchive

- **WHEN** the user archives a thread that has an active scheduled task, and then restores it from the sidebar's Archived section
- **THEN** the thread is no longer archived, and no scheduled task targets it or was created by it

### Requirement: Archiving deletes the thread's scheduled tasks

Whenever a thread is archived, by the user (directly or through an ancestor) or by an agent through `archive_child_threads`, the system SHALL delete, in the same action, every scheduled task in any status whose existing-thread target or creating thread is that thread. It SHALL record no error and no run, save `scheduled-tasks.json`, and leave other threads' tasks unchanged.

#### Scenario: Deleted by target or creator, nothing recorded

- **WHEN** the scheduled-task owner is told that thread A was archived, and it holds an active task targeting A, a completed task targeting A, a paused task with a new-thread target created by A, and an active task targeting thread B created by B
- **THEN** only the task for B remains, the tasks list is saved exactly once, no run or error is added to the task for B, and firing due tasks afterwards delivers nothing to A

#### Scenario: User archive removes the schedules a thread created

- **WHEN** thread A creates a scheduled task with a new-thread target (no `session_id`), thread B has a wake-up of its own, and the user archives A from the sidebar
- **THEN** the task A created is gone from the app state and from `scheduled-tasks.json`, the Scheduled view's All tab shows no row with its title, and B's wake-up is still active

#### Scenario: Agent archive

- **WHEN** a parent's child thread has finished its run and has an active wake-up targeting it, and the parent calls `archive_child_threads` for that child
- **THEN** the tool reports the child archived, and the wake-up is gone from the app state and from `scheduled-tasks.json`

### Requirement: Only the user's own message can wake an archived thread

The system SHALL refuse every message to an archived thread that is not the user's own composer send (scheduled runs, `send_message_to_thread`, child notices, any other agent or background delivery). A refused message SHALL NOT be sent or queued, start a run, or unarchive the thread, also when the archive lands after the sender's check. The user's own send SHALL still restore the thread, as before.

#### Scenario: An archive that lands while a background send waits is not undone

- **WHEN** the driver is given a message that is not marked as the user's own send, for an idle session while a reload of that session is in flight, the session is archived before the reload finishes, and the reload then finishes
- **THEN** the send fails with "The target thread is archived.", the session is still archived, and no prompt reached the session
- **AND** the same holds when the archive lands after the send passed its first check and before the prompt is given to pi, when the session is being reopened from the catalog while the archive is written (the catalog keeps the archive), and when the message text names a registered extension command (only a card button's explicit extension command is exempt); and when the archive is written to the catalog alone while a reopen of that session starts, when a queued follow-up is waiting for an earlier queue step, and a refused send leaves a Stop that came meanwhile in place; and the last archived check and the hand-over to pi (prompt, queue, or shell command) are one synchronous step with nothing awaited between them; a queued message that is not the user's is checked again just before it reaches pi, and none starts in a thread that was archived, including one whose start is saving while the archive lands; a shell command that is not the user's is refused with the error "The target thread is archived." before any extension hook sees it and again before it runs, and records no result; and a refused send leaves a config change that came meanwhile in place

#### Scenario: A non-user message cannot be queued on an archived thread

- **WHEN** the driver is asked to queue a new message that is not marked as the user's own send, for a running session that is archived
- **THEN** the call fails with "The target thread is archived.", the session is still archived, and its queue is unchanged
- **AND** a late queue replacement for an archived session that reuses the id of a message Stop cleared is refused too, whether or not it is marked as the user's own send, and nothing is started

#### Scenario: The user's own send still restores an archived thread

- **WHEN** the driver is given a message marked as the user's own send for an idle archived session, and a new queued message marked the same way for a running archived session
- **THEN** both sessions are no longer archived, the prompt reaches the first, and the second's queue holds the message

#### Scenario: The app never unarchives a thread for an agent's message

- **WHEN** a message that is not the user's own submit is delivered, through the agent message path and through the background delivery path, to a thread that the app state shows as archived, once while idle and once while running
- **THEN** each delivery fails with "The target thread is archived.", and the driver is never asked to unarchive, send or queue anything for that thread
- **AND** when the same deliveries go to a thread that is not archived, no send or queue call the driver receives is marked as the user's own send, while the user's own composer submit is marked that way

#### Scenario: send_message_to_thread names an archived thread

- **WHEN** thread B is archived, and thread A calls `send_message_to_thread` with B's thread id
- **THEN** the tool returns an error and does not report the message as sent or queued, B is still archived and idle, and the model server receives no agent request for B at all, whatever its text (requests are attributed by the session pi names in them, never by their text), including after a later message to another live thread has gone through the same path and that thread is idle again

### Requirement: Archiving the last open thread shows the New thread screen

When the thread on screen is archived alone, from the desktop, from the phone or by "Done and archive", and its project has no other open thread, the window SHALL show the New thread screen of the project with no thread selected. A project includes its worktrees; for a thread in a worktree, the screen SHALL be that of the root project. While the root is not in the app, a worktree still in the app counts as the project. When the project has another open thread, the window SHALL go to that thread.

#### Scenario: The next place depends on the open threads that are left

- **WHEN** the next selection is computed for the archive of the selected thread A in five states:
  - (a) A is the only thread of project P
  - (b) A is in a worktree of P, and the only other thread of P is archived
  - (c) A is in a worktree of P, and P has the open thread R
  - (d) A is the only thread of P, its run goes on, and it is marked `archivePending`, as "Done and archive" leaves it
  - (e) A is the only thread of a worktree whose root project is not in the app, and another project in the app has an open thread
- **THEN** in (a), (b) and (d) the selected project is P, no thread is selected, and the active view is "new-thread"
- **AND** in (c) R is the selected thread and the active view is "threads"
- **AND** in (e) the worktree is the selected project, no thread is selected, and the active view is "new-thread"

#### Scenario: A desktop archive of the only open thread shows the New thread screen

- **WHEN** the window shows "Only thread", the only thread of its project, and the user archives it from its sidebar row and accepts the confirm question
- **THEN** the thread has an `archivedAt` time, the New thread screen is visible, and no chat header shows "Only thread"
- **AND** the app state has the active view "new-thread", the same project selected and no thread selected
