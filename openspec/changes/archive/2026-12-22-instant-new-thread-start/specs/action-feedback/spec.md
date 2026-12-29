## REMOVED Requirements

### Requirement: Starting a thread shows its progress until the thread opens

**Reason**: Main now answers a start at once, and the window shows the starting thread with its setup steps instead of waiting on the New thread screen.

**Migration**: The `thread-setup` requirement "A started thread opens at once and shows its setup inline" covers the visible progress of a start. The pending "Starting thread..." button while main's start handler itself is held stays covered by "A new-thread start runs once while main is slow".
