## MODIFIED Requirements

### Requirement: A phone archive command archives the thread like the sidebar

A phone `command` with the `archive` action SHALL run the sidebar's Archive (`archiveSession`): it stops the thread and archives it with every thread it started and its workflow tree. It SHALL run in the window action queue, in the window that shows the thread when one does, so that window moves off the thread. It SHALL answer after the archive ends, with `ok` true or the store's error. An unknown thread SHALL get "Unknown thread" and an archived thread "The thread is archived".

#### Scenario: A phone archives a thread with the thread it started, and an unknown or archived thread is refused

- **WHEN** the desktop has a thread "Parent thread" that started a child thread, the child is idle and still open, the window shows "Parent thread", a test phone is paired and subscribed, and the phone sends `archive` for "Parent thread" as command "c1"
- **THEN** the answer to "c1" is `ok` true, both threads have `archivedAt` set in the desktop state, the window's active view is the New thread screen (`activeView` "new-thread"), the sidebar's active list no longer shows "Parent thread", and the phone gets a `state_change` whose `removed_threads` holds both thread ids
- **AND** an `archive` for "Parent thread" again as "c2" answers `ok` false with "The thread is archived", and an `archive` for the thread id "nope:nope" as "c3" answers `ok` false with "Unknown thread"
- **AND** when the window shows "Second thread", the only open thread of the project, and the phone sends `archive` for it, the thread gets `archivedAt`, the New thread screen is visible with no chat header "Second thread", and the desktop state has `activeView` "new-thread", the same project selected and no thread selected
