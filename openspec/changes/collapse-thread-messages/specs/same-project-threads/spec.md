## ADDED Requirements

### Requirement: A message within the caller's own worktree names the sending thread

A message to a thread listed as `child` or `workspace` SHALL still go through the receiver's composer path. Its text SHALL start with the origin header with the sender's project, `<workspaceId>:<sessionId>` id and title. The receiver SHALL be able to reply to that id.

Why: the receiving model must know that a parent's or a worker's message came from another thread and not from the user.

#### Scenario: A parent and its child message each other with the origin header

- **WHEN** a thread titled "Parent 3P" in worktree A creates a child with `create_child_thread`, sends the child "Child task 4D" with `send_message_to_thread` to the child thread id that `list_threads` shows, and the child then sends "Child report 5E" to the thread id in the header it received
- **THEN** both sends have no error, the child's model receives a user message exactly equal to `[Message from project "<project>" in thread "<A workspaceId>:<parent sessionId>" titled "Parent 3P"]`, a blank line and "Child task 4D"
- **AND** the parent's model receives a user message exactly equal to `[Message from project "<project>" in thread "<child workspaceId>:<child sessionId>" titled "<child title>"]`, a blank line and "Child report 5E", where the child title is the child's title when it sent
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "a parent and its child message each other with the origin header"`

## REMOVED Requirements

### Requirement: Messages within the caller's own worktree are unchanged

**Reason**: Messages from a parent or a worker arrived without any origin, so the user saw them as their own chat and the model could not tell them from the user's words. They now carry the origin header, as the requirement "A message within the caller's own worktree names the sending thread" says.

**Migration**: Messages within one worktree still use the receiver's composer path. Only the delivered text changes: it starts with the origin header. Old transcript messages keep their text.
