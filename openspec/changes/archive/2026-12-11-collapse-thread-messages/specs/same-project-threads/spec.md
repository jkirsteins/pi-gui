## ADDED Requirements

### Requirement: A message within the caller's own worktree names the sending thread

A message to a thread listed as `child` or `workspace` SHALL be delivered as a thread message, like a message to any other thread. Its content SHALL start with the origin header with the sender's project, `<workspaceId>:<sessionId>` id and title. The receiver SHALL be able to reply to that id.

Why: the receiving model must know that a parent's or a worker's message came from another thread and not from the user.

#### Scenario: A parent and its child message each other with the origin header

- **WHEN** a thread titled "Parent 3P" in worktree A creates a child with `create_child_thread`, sends the child "Child task 4D" with `send_message_to_thread` to the child thread id that `list_threads` shows, and the child then sends "Child report 5E" to the thread id in the header it received
- **THEN** both sends have no error, and a model request of the child session holds a user message exactly equal to `[Message from project "<project>" in thread "<A workspaceId>:<parent sessionId>" titled "Parent 3P"]`, a blank line and "Child task 4D"
- **AND** a model request of the parent session holds a user message exactly equal to `[Message from project "<project>" in thread "<child workspaceId>:<child sessionId>" titled "<child title>"]`, a blank line and "Child report 5E", where the child title is the child's title when it sent
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "a parent and its child message each other with the origin header"`

### Requirement: A message within the caller's own worktree leaves the receiver's draft alone

A message to a thread listed as `workspace` SHALL NOT change the receiver's composer draft.

Why: the user may be typing in a lead while its worker reports to it, and the old path deleted the draft.

#### Scenario: A message within the caller's own worktree keeps the receiver's draft

- **WHEN** worktree A holds a sender thread and a receiver thread whose composer holds the unsent draft "Half-typed note 3L", and the sender's agent calls `send_message_to_thread` with the receiver's id as listed (relationship `workspace`) and the message "Same worktree hello 3M"
- **THEN** the tool result has no error, a model request of the receiver session ends with a user message that ends with "Same worktree hello 3M", and the receiver's composer still holds exactly "Half-typed note 3L"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "a message within the caller's own worktree keeps the receiver's draft"`

## REMOVED Requirements

### Requirement: Messages within the caller's own worktree are unchanged

**Reason**: Messages from a parent or a worker arrived without any origin, so the user saw them as their own chat and the model could not tell them from the user's words. They are now thread messages with the origin header, as the requirement "A message within the caller's own worktree names the sending thread" says.

**Migration**: Messages within one worktree now take the background path that messages to other worktrees take, so the receiver's composer draft is left alone. Old transcript messages keep their text and show as they were sent.
