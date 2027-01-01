# start-thread-tool Specification

## Purpose

The tool `start_thread` lets an agent start a new, independent thread of its project, for work that the user chose to do apart from the current thread.

## Requirements

### Requirement: start_thread starts an independent thread in a new worktree of the project

pi-gui SHALL give agents a tool `start_thread` with a required `title` and `prompt` and an optional `process`. In a git project it SHALL start a thread with that title in a new git worktree made from the project's primary checkout at its HEAD, also when the caller is in a linked worktree. The result SHALL name the new thread's id.

#### Scenario: A thread in a linked worktree starts one

- **WHEN** a thread in a linked worktree calls `start_thread` in a git project
- **THEN** the new thread runs in a new worktree at the primary checkout's HEAD, and the result holds its `<workspaceId>:<sessionId>` id

### Requirement: A started thread runs on its own

The new thread SHALL NOT be a child of the caller and SHALL NOT be selected. It SHALL start running at once.

#### Scenario: The user stays where they are

- **WHEN** `start_thread` succeeds
- **THEN** the new thread has a sidebar row and runs, and the selected thread stays selected

### Requirement: A started thread uses the project's default model and effort

In a git project the new thread SHALL use the project's default model and effort, not the caller's.

#### Scenario: The caller runs another model

- **WHEN** a caller set to another model and effort calls `start_thread` in a git project
- **THEN** the new thread has the project's default model and effort

### Requirement: The started thread's first message names the calling thread

pi-gui SHALL deliver the prompt as the new thread's first message, with the origin header of the calling thread (see `same-project-threads`). A message the user sends in the new thread before the prompt is delivered SHALL come after it.

#### Scenario: The new thread runs the prompt

- **WHEN** the new thread starts
- **THEN** its first message is the prompt under the origin header, and it shows "From thread <caller title>"

#### Scenario: The user writes first

- **WHEN** the user sends a message before the prompt is delivered
- **THEN** the prompt is the first message and the user's message follows

### Requirement: A prompt cannot forge the origin header

pi-gui SHALL refuse a prompt that already starts with an origin header, before it creates anything.

#### Scenario: A prompt starts with a header

- **WHEN** the prompt begins with an origin header
- **THEN** the result is an error that says it cannot start with it, and no thread or worktree exists

### Requirement: A folder that is not a git repository gets a Local thread

When the caller's project is not a git repository, pi-gui SHALL start the new thread in the project folder itself, as New thread does there, and SHALL create no worktree.

#### Scenario: A plain folder

- **WHEN** a thread in a folder without git calls `start_thread`
- **THEN** the new thread belongs to that folder and no worktree is created

### Requirement: A child thread cannot start threads

pi-gui SHALL refuse `start_thread` from a thread that is listed as a child thread, with an error that tells it to report to its parent thread, and SHALL create nothing.

#### Scenario: A child's call is refused

- **WHEN** a child thread calls `start_thread`
- **THEN** the result is that error, and no thread or worktree exists

### Requirement: A started thread whose events reach the app late is reported as started

When the send of the first prompt returns while the app still shows the new thread as running, the tool SHALL wait for the thread's events before it decides. It SHALL report a start when they show the prompt with a reply or a running thread, and SHALL NOT report "its prompt was not delivered" for a run that started.

#### Scenario: The run's events arrive after the send returned

- **WHEN** the app has applied the thread's "running" update, the send returns first, and the prompt and reply arrive later
- **THEN** the result has no error

### Requirement: Real delivery failures are still reported

`start_thread` SHALL report "its prompt was not delivered" when the prompt never reached the thread or the run failed. A run that fails after the send returned SHALL be reported with the run's own error message.

#### Scenario: The prompt never reached the thread

- **WHEN** the send returns, the thread is not shown as running and its transcript has no prompt
- **THEN** the result says "its prompt was not delivered"

#### Scenario: The run failed

- **WHEN** the thread runs and then its run fails
- **THEN** the result says "its prompt was not delivered" and gives the run's error

### Requirement: start_thread starts Lifecycle unless asked for Freeform

`process` SHALL be `lifecycle` or `freeform`, and the tool's description SHALL say to choose `freeform` only when the user asked for it. Without `process`, or with `lifecycle`, the new worktree SHALL NOT be marked Freeform, so the thread runs Lifecycle where it can.

#### Scenario: No process is given

- **WHEN** `start_thread` is called without `process` in a project with the lifecycle
- **THEN** the new thread is a Lifecycle lead

### Requirement: A Freeform start marks the worktree first

With `freeform` in a git project, pi-gui SHALL mark the new worktree Freeform (`pi-gui-freeform` in its git folder) before the thread's session starts.

#### Scenario: Freeform is asked for

- **WHEN** `process` is `freeform`
- **THEN** the new thread's worktree is marked and it gets no lifecycle message

### Requirement: An unknown process is refused

A `process` with any other value SHALL be refused before anything is created, with the error "process must be lifecycle or freeform".

#### Scenario: Another value

- **WHEN** `process` is neither value
- **THEN** the result is that error and no thread or worktree exists
