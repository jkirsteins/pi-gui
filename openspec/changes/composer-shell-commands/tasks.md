# Tasks

## 1. Driver: run, record and show shell commands

- [ ] 1.1 Add `parseShellCommand` and the `kind: "shell"` transcript item to `@pi-gui/session-driver`; verify with `pnpm build:shared` and `pnpm typecheck`.
- [ ] 1.2 Route shell commands in the supervisor send path through `user_bash`, `executeBash` / `recordBashResult`, with running state, live output item and idle afterwards; map persisted `bashExecution` entries to shell items; verify with the driver tests for extension result and operations in `packages/pi-sdk-driver/test/shell-commands.test.mts`.
- [ ] 1.3 Make `cancelCurrentRun` call `abortBash()` when a command runs; covered by the Stop scenario in group 2.
- [ ] 1.4 Keep queued shell entries, and everything behind them, out of pi's queue; run a shell head from `startQueuedMessageWhenIdle`; refuse steering a shell entry; verify with the driver test "a queued shell command runs after the turn and before the follow-up behind it".

## 2. Desktop: composer, timeline and queue UI

- [ ] 2.1 Add the `test:core:shell-commands` script and `apps/desktop/tests/core/composer-shell-commands.spec.ts`, writing each scenario's test before its code.
- [ ] 2.2 Composer: shell-mode indicator, refuse an empty command, keep attachments and annotations on a shell send (main and renderer); verify with "composer shows shell mode for bang drafts", "empty bang command is not sent", "attachments stay after a shell command".
- [ ] 2.3 Timeline Shell card (command, streaming output, exit code, cancelled, not-shared marker), i18n strings; verify with the run, failure, streaming, new-thread, context, stop, history and restart tests.
- [ ] 2.4 Queued message row for a shell command without the steer action; verify with "shell command sent mid-turn is queued without steer".

## 3. Integration

- [ ] 3.1 Run every scenario's `Verified by` command and `pnpm check`; fix what fails.
- [ ] 3.2 Verify on the real Electron surface with the verify-pi-gui skill: send `!echo hi`, `!!echo hi`, and a `!` command mid-turn, and record what was seen.
