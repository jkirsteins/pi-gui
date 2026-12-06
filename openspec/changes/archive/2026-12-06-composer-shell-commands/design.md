# Design

## Context

- pi's `AgentSession` already has everything: `executeBash(command, onChunk, { excludeFromContext, id, operations })`
  runs the command in the session cwd and emits `bash_execution_update` events, `recordBashResult`
  writes a `bashExecution` message (deferred to the end of a turn while streaming), `abortBash()`
  cancels, and `convertToLlm` turns `bashExecution` into a user message unless
  `excludeFromContext` is set. Extensions intercept through `extensionRunner.emitUserBash(...)`,
  which terminal pi calls before running (see `handleBashCommand` in pi's interactive mode).
- pi-gui sends composer text through `submitComposer` (main) -> `PiSdkDriver.sendUserMessage` ->
  `SessionSupervisor.sendReadyMessage`. While a turn runs, the app sends with
  `deliverAs: "followUp"` and the supervisor mirrors its queue (`record.queuedMessages`) into
  pi's own steer/follow-up queue (`changeQueue`, `queueWithPi`), starting leftovers once idle
  (`startQueuedMessageWhenIdle`).
- The transcript has no item for `bashExecution`; only the tree modal names it.

## Goals / Non-Goals

**Goals:** terminal pi parity for `!` and `!!` in the composer, timeline, cancel and history,
with the one deliberate difference the user chose: a command sent mid-turn is queued, not run
at once.

**Non-Goals:** an interactive terminal (the integrated terminal already exists), editing or
re-running a Shell card, shell-mode history navigation, changing the integrated terminal.

## Decisions

1. **One parser, shared.** A pure `parseShellCommand(text)` in `@pi-gui/session-driver` returns
   `{ command, excludeFromContext }` or `undefined`. A draft is a shell command when, after
   `trimStart()`, it starts with `!`; `!!` sets `excludeFromContext`; the command is the rest,
   trimmed, and must be non-empty. The renderer uses it for the indicator and to refuse an empty
   command, main uses it to keep attachments, the driver uses it to route. Annotations are not
   formatted into a shell command (as for slash commands, they stay for the next message).
2. **Routing lives in the driver.** `sendReadyMessage` checks the parser before the
   extension-command path. Idle: mark the record running (same bookkeeping as a prompt, so Stop
   shows and further sends queue), emit `user_bash` through the extension runner, then either
   `recordBashResult` with the extension's result or `executeBash` with its operations, then go
   idle and start the queue. Text that is a shell command never reaches `session.prompt`.
3. **New transcript item `kind: "shell"`.** Fields: `id`, `createdAt`, `command`, `output`,
   `exitCode?`, `cancelled`, `truncated`, `excludeFromContext`, `status: "running" | "done"`,
   `fullOutputPath?`. Persisted `bashExecution` messages map to `done` items in file order. While
   a command runs, the supervisor keeps one live item with `status: "running"` and appends
   `bash_execution_update` deltas (through the existing streaming publish path, so updates stay
   throttled); when the result is recorded, the persisted entry replaces it in place, keeping the
   identity stable, as live and persisted messages do today.
4. **Queue: shell entries stay in pi-gui.** A queued message whose text parses as a shell command
   is kept in `record.queuedMessages` but never handed to pi's queue, and nothing behind it is
   either: `queueWithPi` hands pi only the messages before the first shell entry. When idle,
   `startQueuedMessageWhenIdle` starts the head; a shell head runs through the path in decision 2,
   and the start loop continues with the next head when it finishes. Steering a shell entry is
   refused in the driver and the row hides the steer button. Stop keeps its current rule and
   clears the queue.
5. **Stop.** `cancelCurrentRun` calls `abortBash()` when `session.isBashRunning`, in addition to
   the existing abort. The cancelled result is recorded by pi, so the card shows "cancelled".
6. **Renderer.** The composer shows a shell-mode badge (`data-testid="composer-shell-mode"`,
   with `data-mode="shared" | "not-shared"`). The timeline renders a Shell card
   (`data-testid="shell-card"`) with the command, a monospace output block, the exit code or
   "cancelled", a running state, and a not-shared marker for `!!`. Strings go through i18n.
7. **Tests.** Electron core spec `apps/desktop/tests/core/composer-shell-commands.spec.ts`, run by a
   new package script `test:core:shell-commands` shaped like the other `test:core:*` scripts, and
   using `startScriptedOpenAiServer` (model requests) and `startHangingOpenAiServer` (a turn that
   stays running). Driver tests in `packages/pi-sdk-driver/test/shell-commands.test.mts`, shaped
   like `queue-after-settle.test.mts` (gated stream function, extension factories).

## Risks / Trade-offs

- **Ordering in pi's queue.** Holding everything behind a queued shell command back from pi means
  those messages no longer arrive mid-turn as pi follow-ups; they start as new turns after the
  command. That is the order the user asked for.
- **Large output.** pi truncates and saves full output to a file (`truncated`, `fullOutputPath`);
  the card shows what pi kept and the path, it does not load the full file.
- **Paths on macOS.** `pwd` can print `/private/var/...` for a `/var/...` workspace; the test
  compares real paths.
