## ADDED Requirements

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
