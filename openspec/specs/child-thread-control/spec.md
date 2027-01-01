# child-thread-control Specification

## Purpose

Gives a parent thread control over the threads under it: stopping a child that must not keep working, and archiving idle threads. A thread **under** a thread is a child, a subtask lead of the workflow it runs, or a thread under one of those. A thread is **idle** when it is not running, has no queued message, no pending start and no open dialog, and has started its work. A **helper** is a child whose `create_child_thread` prompt has no `Role:` header. How a message reaches a running child is in `thread-messages`.

## Requirements

### Requirement: A parent can stop a running direct child

pi-gui SHALL give agents a tool `stop_child_thread` that takes a direct child's thread id and a reason. It SHALL end the child's run, close the child's open questions, drop its queued messages and leave it idle, so that `archive_child_threads` can archive it in the same parent turn.

#### Scenario: Stop in a tool call, then archive

- **WHEN** a parent stops a child that is inside a tool call and has a queued follow-up, and archives it in the same turn
- **THEN** the run ends, the follow-up is never delivered, and the child is archived

### Requirement: Only a direct child can be stopped

`stop_child_thread` with the id of a thread that is not the caller's direct child SHALL fail with an error that says only direct child threads can be stopped, and that thread SHALL keep running.

#### Scenario: Not a direct child

- **WHEN** the id names a grandchild, a sibling or no thread
- **THEN** the call fails and nothing stops

### Requirement: A stopped thread never shows as running again

When a run is stopped, the app SHALL hear that the thread is idle only after every update the stopped run sent before, and the stop SHALL return only after that.

#### Scenario: Updates are still on their way

- **WHEN** a streaming run is stopped while some of its updates wait
- **THEN** the last update the app gets is idle, and no later update shows the thread running

### Requirement: A stopped child's transcript says who stopped it

pi-gui SHALL add a visible note to the stopped child's transcript that names the parent thread and the reason, without starting a new run in the child.

#### Scenario: Note in the child

- **WHEN** a parent stops its child with a reason
- **THEN** the child's transcript shows who stopped it and why, and the child stays idle

### Requirement: Any idle thread under the caller can be archived

`archive_child_threads` SHALL archive each given thread, named by its session id or as `<workspaceId>:<sessionId>`, that is idle and under the calling thread, whatever its last run outcome: completed, failed, stopped (also by the user) or incomplete.

#### Scenario: An idle child of any outcome

- **WHEN** a parent archives idle children whose last runs completed, failed, were stopped or have no final reply
- **THEN** all of them are archived

#### Scenario: A thread further down

- **WHEN** a workflow thread archives a subtask lead, or a worker under one
- **THEN** that thread and every thread under it are archived, and the threads above it are not

### Requirement: Archiving takes the whole tree or nothing

The tool SHALL archive every unarchived thread under a target, each after the threads under it, then the target. If one of them is running or has queued messages, it SHALL archive none and skip the target with the reason `Thread "<title>" under it is running or has queued messages; nothing was archived.`

#### Scenario: Every thread under the target is idle

- **WHEN** a target with idle threads under it is archived
- **THEN** they are archived from the deepest up, also one that was restored while the tool ran

#### Scenario: A thread under the target is busy

- **WHEN** one thread under the target is running
- **THEN** the target is skipped with that reason and nothing is archived

### Requirement: Archiving ends a thread's worktree and scheduled tasks

An archived thread's owned worktree SHALL be retired and its scheduled tasks deleted.

#### Scenario: Threads with worktrees and schedules are archived

- **WHEN** a tree of threads is archived
- **THEN** their owned worktrees are retired and their scheduled tasks are gone

### Requirement: The archive tool skips targets that are not idle or not under the caller

The tool SHALL skip, with a reason and without archiving, a target that is running or has queued messages ("Child thread is running or has queued messages; it was not archived."), has not started its work ("Child thread has not started its work; it was not archived.") or is already archived ("Child thread is already archived.").

#### Scenario: The target is busy

- **WHEN** the target is running or has a queued message
- **THEN** it is skipped with the running reason

#### Scenario: The target has not started

- **WHEN** the target is idle but has no worker response
- **THEN** it is skipped with the not-started reason

#### Scenario: The target is already archived

- **WHEN** the user archives the target while the tool runs
- **THEN** it is skipped with the archived reason and not archived twice

### Requirement: Only threads under the caller can be archived

The tool SHALL skip a thread that is not under the caller, and the caller itself, with the reason "Only threads under this thread can be archived."

#### Scenario: A thread outside the caller's tree

- **WHEN** a target is another thread's child or the caller itself
- **THEN** it is skipped with that reason

### Requirement: Idleness holds at the moment of the archive write

A thread that starts a turn or gets a queued message after the tool checked it SHALL be skipped with a reason that it is running, waiting or has queued messages, and SHALL NOT be archived.

#### Scenario: A turn starts between check and write

- **WHEN** a child starts a turn after the check and before the archive is written
- **THEN** it is skipped and nothing is written

### Requirement: Archiving leaves the user's view alone

`archive_child_threads` SHALL leave the user's selection, transcript and drafts unchanged.

#### Scenario: Children are archived while the user works

- **WHEN** a parent archives children
- **THEN** the user's selected thread, its transcript and the drafts stay

### Requirement: The archive tool describes what it archives

The tool's texts SHALL say that it archives idle threads with every thread under them. A guideline SHALL say to use it only after the user explicitly asks.

#### Scenario: Tool text

- **WHEN** an agent reads the tool's definition
- **THEN** it says idle threads, with every thread under them, and only when the user asks

### Requirement: The stop tool says when to use it

A `stop_child_thread` guideline SHALL say to use it only when a child's work must end now, and a guideline SHALL say "An idle child needs no stop before archive_child_threads."

#### Scenario: Stop tool text

- **WHEN** an agent reads the tool's definition
- **THEN** it holds both guidelines

### Requirement: A helper is archived once its report reaches its parent

In every thread, when a run-ended thread message from a helper is added to its parent's transcript, or the parent stops it with `stop_child_thread`, the app SHALL archive the helper with every thread under it, as `archive_child_threads` does. It SHALL do so only while that tree is idle and the helper owes no newer notice.

#### Scenario: A helper's report arrives

- **WHEN** the run-ended message of an idle helper, completed or failed, reaches its parent
- **THEN** the helper and the threads under it are archived

#### Scenario: The parent stops a helper

- **WHEN** a parent stops a helper with `stop_child_thread`
- **THEN** it is archived after the stop note, and the result says "It was archived."

#### Scenario: A helper is still busy

- **WHEN** a helper is running or owes a newer notice when its message arrives
- **THEN** it is not archived

### Requirement: A child with a role is not archived by a report

A child whose prompt names a role SHALL NOT be archived when its report reaches its parent.

#### Scenario: A worker with a role reports

- **WHEN** a designer's run-ended message reaches its lead
- **THEN** the designer is not archived

### Requirement: An agent is told that helpers are archived

A `create_child_thread` guideline SHALL say "A child whose prompt has no Role: header is archived once its report reaches you. For more work, start a new child thread."

#### Scenario: Tool text

- **WHEN** an agent reads the tool's definition
- **THEN** it holds that guideline
