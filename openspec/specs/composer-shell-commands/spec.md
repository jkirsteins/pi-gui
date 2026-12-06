# composer-shell-commands Specification

## Purpose

Let the user run a shell command from the composer with `!` (output shared with the agent) or
`!!` (output kept from the agent), see it in the timeline, and cancel or queue it, matching
terminal pi.

## Requirements

### Requirement: A `!` message runs as a shell command

The system SHALL run a sent message whose text, after leading whitespace, starts with `!` as a
shell command in the thread's workspace folder, SHALL NOT send it to the model, and SHALL show
it in the timeline as a Shell card with the command, its output and its exit code.

#### Scenario: Command runs in the workspace and its output is shown

- **WHEN** the user sends `!pwd` in an idle thread
- **THEN** a Shell card shows the command `pwd`, the thread's workspace path as output and exit code 0, and no request reaches the model
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:shell-commands -g "bang command runs in the workspace and shows its output"`

#### Scenario: A failing command shows its exit code

- **WHEN** the user sends `!echo broken; exit 3`
- **THEN** the Shell card shows the output `broken` and marks the command as failed with exit code 3
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:shell-commands -g "failing command shows its exit code"`

#### Scenario: Output streams while the command runs

- **WHEN** the user sends `!echo first-line; sleep 5; echo second-line`
- **THEN** the Shell card shows `first-line` while the command is still running and before `second-line` is printed
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:shell-commands -g "output streams while the command runs"`

#### Scenario: An empty command is not sent

- **WHEN** the user sends a draft that is only `!` or only `!!`, with or without spaces after it
- **THEN** nothing runs, nothing reaches the model, no Shell card appears and the draft stays in the composer
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:shell-commands -g "empty bang command is not sent"`

#### Scenario: The first message of a new thread can be a shell command

- **WHEN** the user sends `!echo new-thread-shell` from the new-thread composer
- **THEN** the thread is created and shows a Shell card with the output `new-thread-shell`, and no request reaches the model
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:shell-commands -g "new thread can start with a shell command"`

### Requirement: The composer shows shell mode

The system SHALL show a shell-mode indicator in the composer while the draft starts with `!`,
SHALL show a distinct not-shared indicator while it starts with `!!`, and SHALL show neither for
other drafts.

#### Scenario: Indicator follows the draft

- **WHEN** the user types `!ls`, then changes it to `!!ls`, then to `ls`
- **THEN** the composer shows the shell indicator, then the not-shared shell indicator, then no indicator
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:shell-commands -g "composer shows shell mode for bang drafts"`

### Requirement: Attachments are kept for the next message

The system SHALL leave composer attachments in place when a shell command is sent, so they go
with the next ordinary message.

#### Scenario: An image stays after a shell command

- **WHEN** the composer holds an image attachment and the user sends `!echo kept`
- **THEN** the Shell card shows `kept` and the image is still attached in the composer
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:shell-commands -g "attachments stay after a shell command"`

### Requirement: `!` output reaches the agent and `!!` output does not

The system SHALL include the command and output of a `!` command in the agent's context on its
next turn, and SHALL exclude a `!!` command from that context and mark its Shell card as not
shared with the agent.

#### Scenario: `!` output is in the next model request

- **WHEN** the user sends `!echo shared-marker`, then sends the prompt `next`
- **THEN** the model request for `next` contains `shared-marker`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:shell-commands -g "bang output reaches the next model request"`

#### Scenario: `!!` output is not in the next model request

- **WHEN** the user sends `!!echo private-marker`, then sends the prompt `next`
- **THEN** the Shell card is marked as not shared with the agent, and the model request for `next` does not contain `private-marker`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:shell-commands -g "double bang output stays out of the model request"`

### Requirement: Stop cancels a running shell command

The system SHALL treat a thread as running while its shell command runs, SHALL show the Stop
control, and SHALL cancel the command when the user stops it.

#### Scenario: Stopping a long command

- **WHEN** the user sends `!sleep 30` and presses Stop while it runs
- **THEN** within 5 seconds the Shell card shows the command as cancelled and the thread is idle
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:shell-commands -g "stop cancels a running shell command"`

### Requirement: A shell command sent during a turn is queued

The system SHALL queue a `!` or `!!` command sent while the agent is mid-turn, SHALL run it after
the turn ends in queue order, and SHALL hold messages queued behind it until it has finished.
A queued shell command SHALL NOT offer the steer action.

#### Scenario: Queued during a turn

- **WHEN** the agent is mid-turn and the user sends `!echo queued-shell`
- **THEN** the command appears in the queued messages without a steer action, and no Shell card appears while the turn is still running
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:shell-commands -g "shell command sent mid-turn is queued without steer"`

#### Scenario: Runs after the turn, before the follow-up behind it

- **WHEN** during a turn the user queues `!echo queued-marker` and then the follow-up `after`, and the turn ends
- **THEN** the command runs after the turn's reply and before the follow-up starts, and the model request for `after` contains `queued-marker`
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/shell-commands.test.mts "a queued shell command runs after the turn and before the follow-up behind it"`

### Requirement: Past shell commands show in the timeline

The system SHALL show every shell command recorded in a session, including ones run in terminal
pi, as a Shell card in its place in the timeline when the session is opened, with its command,
output, exit code, cancelled state and not-shared marker.

#### Scenario: Session recorded elsewhere

- **WHEN** the user opens a session whose file holds a `!` command with exit code 0, a `!!` command, and a command with exit code 1
- **THEN** the timeline shows three Shell cards in file order with their commands, outputs and exit codes, and only the `!!` card is marked as not shared
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:shell-commands -g "recorded shell commands show when a session is opened"`

#### Scenario: Survives a restart

- **WHEN** the user runs `!echo persisted-shell` and restarts the app
- **THEN** the thread still shows the Shell card with the output `persisted-shell`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:shell-commands -g "shell card survives a restart"`

### Requirement: Extensions can handle shell commands

The system SHALL give extensions that handle pi's `user_bash` event the same control as terminal
pi: a returned result is shown and recorded instead of running the command locally, and
returned operations are used to run it.

#### Scenario: Extension supplies the result

- **WHEN** an extension returns a result with output `from-extension` for `user_bash`, and the user sends `!touch should-not-exist`
- **THEN** the Shell card shows `from-extension`, and the file `should-not-exist` is not created in the workspace
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/shell-commands.test.mts "a user_bash extension result replaces local execution"`

#### Scenario: Extension supplies the operations

- **WHEN** an extension returns operations for `user_bash` whose execution prints `via-operations`, and the user sends `!echo local`
- **THEN** the Shell card shows `via-operations` and not `local`
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/shell-commands.test.mts "user_bash extension operations run the command"`

### Requirement: Only the user's composer runs shell commands

The system SHALL run a `!` or `!!` message as a shell command only when the user sends it from
the composer, and SHALL refuse, with an error that says so, a message starting with `!` that an
agent sends to a thread or that a scheduled task delivers, without running it or sending it to
the model.

#### Scenario: An agent cannot run a shell command in another thread

- **WHEN** an agent sends `!touch agent-ran` to another thread with the send-message-to-thread tool
- **THEN** the tool returns an error saying shell commands run only from the composer, the file `agent-ran` is not created, and the target thread shows no Shell card and no new message
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:shell-commands -g "agent message starting with bang is refused"`

#### Scenario: A scheduled task cannot run a shell command

- **WHEN** a scheduled task whose instruction is `!touch scheduled-ran` runs
- **THEN** the file `scheduled-ran` is not created, no Shell card appears, and no request reaches the model
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:shell-commands -g "scheduled instruction starting with bang is refused"`

### Requirement: Agents reading a thread see its shell commands

The system SHALL include each shell command in the thread transcript an agent reads, as the
command and its output for `!`, and as the command alone for `!!`.

#### Scenario: read_thread shows shared output and hides private output

- **WHEN** a thread holds `!echo shared-out` and `!!echo private-out`, and an agent reads that thread with the read-thread tool
- **THEN** the text it gets contains both commands and the output line `shared-out` after `echo shared-out`, and does not contain the output line `private-out`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:shell-commands -g "read thread shows shell commands and hides double bang output"`
