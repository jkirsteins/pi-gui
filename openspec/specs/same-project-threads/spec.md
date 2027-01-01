# same-project-threads Specification

## Purpose

Defines how the thread tools list, read and message threads that live in the other worktrees of the caller's own project, and how such a message shows the receiver where it came from. A project is a primary checkout together with its linked worktrees; each lifecycle task runs in its own worktree. A **listed id** is `<workspaceId>:<sessionId>`.

## Requirements

### Requirement: list_threads includes threads in the project's other worktrees

`list_threads` SHALL list every non-archived thread in the other worktrees of the caller's project, primary checkout included, as `other_worktree` with its listed id, title and worktree name. This SHALL hold with no `workspace`, with the project's name and with `*`.

#### Scenario: A sibling worktree has threads

- **WHEN** the caller lists threads with no `workspace`, its project's name or `*`
- **THEN** the threads of the other worktrees and the primary checkout are listed as `other_worktree`

#### Scenario: A sibling thread is archived

- **WHEN** another worktree holds an archived thread
- **THEN** it is not listed

### Requirement: Threads in the caller's own worktree keep their relationship

Threads in the caller's own worktree SHALL keep the relationships `current`, `child` and `workspace`.

#### Scenario: The caller's worktree holds several threads

- **WHEN** the caller lists threads
- **THEN** it is `current`, its child is `child`, another thread is `workspace`, and none is `other_worktree`

### Requirement: The caller's project is listed before other projects

`list_threads` SHALL order `other_worktree` threads after the threads of the caller's own worktree and before every `other_project` thread, and the 200-thread cut for `*` SHALL keep them. The count of omitted threads SHALL cover only threads of other projects.

#### Scenario: Another project has newer threads

- **WHEN** the caller lists `*` and another project has a thread updated later
- **THEN** it is listed after every thread of the caller's project

#### Scenario: Other projects have more threads than the cut

- **WHEN** other projects hold more than 200 newer threads
- **THEN** the sibling worktree threads stay in the list

### Requirement: read_thread reads a thread in a sibling worktree

`read_thread` SHALL return the transcript of a thread in another worktree of the caller's project given its listed id. A bare session id of such a thread SHALL fail with "Unknown thread", as for other projects.

#### Scenario: Read by the listed id

- **WHEN** the caller reads a sibling worktree's thread by its listed id
- **THEN** it gets the transcript

#### Scenario: Read by a bare session id

- **WHEN** the caller reads a sibling worktree's thread by its session id alone
- **THEN** the result is "Unknown thread: <session id>"

### Requirement: send_message_to_thread delivers to a sibling worktree in the background

`send_message_to_thread` SHALL deliver to a thread in another worktree of the caller's project, named by its listed id, through the background delivery that messages to other projects use. The receiver's composer draft and queued messages SHALL stay as they were.

#### Scenario: The receiver has an unsent draft

- **WHEN** a message reaches a sibling thread whose composer holds a draft
- **THEN** the receiver gets the message and keeps the draft

#### Scenario: The user is editing a queued message

- **WHEN** a message reaches a running sibling thread while the user edits one of its queued messages
- **THEN** the edit stays open with its unsaved text, and the queued message is unchanged

### Requirement: A message to another thread starts with an origin header

A message that `send_message_to_thread` delivers SHALL start with the app-written origin header `[Message from project "<project>" in thread "<listed id>"]`, then a blank line. Inside one project the header SHALL also hold ` titled "<title>"` before the `]`, with the title the sender has when it sends. Headers without the `titled` part SHALL still be read. The receiver SHALL be able to reply to the header's thread id.

#### Scenario: A parent and its child write to each other

- **WHEN** a parent sends its child a message and the child answers to the header's thread id
- **THEN** each receives the other's text under a header that names the sender

#### Scenario: A title holds special characters

- **WHEN** a header is written for a title with a double quote, a backslash or a newline
- **THEN** the project, thread id, title and text are read back as they were

### Requirement: An agent cannot forge the origin header

`send_message_to_thread` SHALL refuse a message that already starts with an origin header, with or without the `titled` part, with an error that says the message cannot start with it. The receiver SHALL get nothing.

#### Scenario: A message starts with a header

- **WHEN** an agent sends a message that begins with an origin header
- **THEN** the result is an error and the receiver's transcript does not hold it

### Requirement: Cross-project messages keep their header and label

A message to a thread in another project SHALL have the origin header without the `titled` part, and the receiver's label SHALL be "From project <project>".

#### Scenario: A message goes to another project

- **WHEN** an agent messages a thread in another project
- **THEN** the receiver shows "From project <sender project>"

### Requirement: A message within the caller's own worktree names the sending thread

A message to a thread listed as `child` or `workspace` SHALL be delivered as a thread message, like a message to any other thread, with the sender's project, listed id and title in its header.

#### Scenario: A worker reports to its lead

- **WHEN** a thread sends a message to a thread in its own worktree
- **THEN** it arrives as a thread message that names the sender

### Requirement: A message within the caller's own worktree leaves the receiver's draft alone

A message to a thread listed as `workspace` SHALL NOT change the receiver's composer draft.

#### Scenario: The receiver holds a draft

- **WHEN** a message reaches a thread of the same worktree that holds an unsent draft
- **THEN** the draft is unchanged

### Requirement: A message from a sibling worktree is labelled with the sending thread

The receiver's timeline SHALL show a message from a sibling worktree as "From thread <sender title>" instead of the header.

#### Scenario: The receiver reads the message

- **WHEN** a thread receives a message from a sibling worktree
- **THEN** it shows "From thread" with the sender's title and not the header text
