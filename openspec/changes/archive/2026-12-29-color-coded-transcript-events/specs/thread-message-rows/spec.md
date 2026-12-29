## MODIFIED Requirements

### Requirement: A message from another thread shows as a collapsed row

The timeline SHALL draw a thread message (see the thread-messages capability) as a left-aligned box of the kind `thread` (see the transcript-event-boxes capability), not as a user bubble. The collapsed box is the row: one line with the sender and the message's one-line summary. The row SHALL be collapsed whenever it is first drawn. The origin header text SHALL NOT show.

Why: the user must not see other threads' messages as their own chat, and these messages are noise until the user wants them.

#### Scenario: A message from another thread is a collapsed row, not a user bubble

- **WHEN** a thread titled "[Build] TASK-147: Parser rework" in worktree A sends a thread in worktree B the message "Please take over 4K", a blank line, and "Details line 4L", and the user opens the receiver thread
- **THEN** the receiver's transcript holds exactly one `thread-message-row` element, with `aria-expanded="false"` on its `thread-message-toggle` button, its `message-project-origin` element reads "From thread [Build] TASK-147: Parser rework" and its `thread-message-preview` element reads "Please take over 4K"
- **AND** the transcript shows no "Details line 4L", no "[Message from project" and no `.timeline-item__bubble` element
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "a message from another thread is a collapsed row, not a user bubble"`
