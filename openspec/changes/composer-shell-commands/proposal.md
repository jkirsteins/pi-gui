# Proposal

## Why

Terminal pi and other harnesses let you type `!cmd` to run a shell command yourself and share its
output with the agent, or `!!cmd` to run it without sharing. pi-gui currently sends `! open x.png`
to the model as an ordinary prompt, and does not show `!` commands from terminal pi sessions
in the timeline. The pi runtime already supports this (`AgentSession.executeBash`,
`recordBashResult`, `abortBash`, the `user_bash` extension event), so pi-gui only has to wire it
up.

## What Changes

- A composer message that starts with `!` runs the rest as a shell command in the thread's
  workspace folder through pi's `executeBash`. The output is recorded in the session and reaches
  the agent's context on its next turn.
- A message that starts with `!!` does the same, but the output is excluded from the agent's
  context.
- The timeline shows a Shell card per command: the command, output that streams in while the
  command runs, the exit code or a cancelled state, and a marker when the output is not sent
  to the agent.
- Shell commands from past sessions, including ones run in terminal pi, show as Shell cards
  when the session is opened.
- Stop cancels a running shell command.
- A `!` command sent while the agent is mid-turn is queued like a follow-up message. It runs
  after the turn ends, in queue order, and messages queued behind it wait for it.
- The composer shows when the draft is in shell mode (`!`) or in shell mode without context
  (`!!`).
- Extensions that handle pi's `user_bash` event can supply the result or the operations, as in
  terminal pi.
- Attachments in the composer are not consumed by a shell command. They stay for the next
  message.
- Only the user's own composer runs shell commands: a message starting with `!` that an agent
  sends to a thread, or that a scheduled task delivers, is refused.
- When an agent reads a thread, its shell commands are included: command and output for `!`,
  the command alone for `!!`.

## Capabilities

### New Capabilities

- `composer-shell-commands`: running shell commands from the composer with `!` and `!!`,
  showing them in the timeline, sharing their output with the agent, cancelling them, and
  queueing them behind a running turn.

### Modified Capabilities

(none)

## Impact

- `packages/session-driver`: a new transcript item kind for shell commands, and a shared pure
  helper that parses `!` and `!!` drafts.
- `packages/pi-sdk-driver`: the send path routes shell commands to `executeBash`, the queue keeps
  shell commands out of pi's own queue, Stop calls `abortBash`, and persisted `bashExecution`
  entries map to transcript items.
- `apps/desktop`: the composer shell-mode indicator, the Shell card in the timeline, the queued
  message row for shell commands (no steer action), and attachment handling on submit.
- Tests: a new driver test file and a new core Electron spec, with a package script to run it.
- No new dependencies.
