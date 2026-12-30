## Context

See proposal.md for why. The code this change touches, as it is today:

- `plugins/lifecycle/src/exec.ts`: `nodeExec` wraps `execFile` with `timeout`, `maxBuffer` 16 MiB and an optional `input`. It takes no signal.
- `plugins/lifecycle/src/gates.ts`: `runChecks(root, scenarios, exec)` runs each distinct `Verified by` command once with `bash -lc` and a 30 minute timeout. A command that passed on the same code is skipped through the check ledger (`ledger.ts`, not changed here). `buildToPr` and `monitorEntry` call it.
- `plugins/lifecycle/src/gate-agent.ts`: `runGateCheck(kind, files, complete)` turns the model reply into a verdict. Anything that is not a clear verdict fails.
- `plugins/lifecycle/extensions/lifecycle.ts`: `gateAgent(ctx, kind, files)` calls `ctx.modelRegistry.complete` with no signal. `scriptGate(place, stage, state)` picks the script gate. `check_gate` ignores both its `signal` and `onUpdate`. `set_stage` passes `signal` to `setStage(params, signal, ctx)` but not to the gates, and ignores `onUpdate`. `setStage` already returns `The run was stopped. Stage stays <stage>.` when the signal is aborted before it writes the state.
- `packages/pi-sdk-driver/src/session-supervisor.ts` (`mapAgentEvent`, case `tool_execution_update`): it forwards `partialResult` only when it is a string (as `text`) or a number (as `progress`).
- `apps/desktop/electron/conversation/app-store-timeline.ts`: `toolUpdated` sets the tool row's `detail` to `event.text` or a progress label.
- `apps/desktop/src/features/conversation/timeline-item.tsx` (`TimelineToolCallItem`): the row header shows `detail` only when the status is `error`. So a running row shows no progress, even if the driver sent it.

## Goals / Non-Goals

Goals: everything in proposal.md.

Non-goals: progress or Stop for `amend_contract`; changing the check ledger; keeping a failed check's artifacts; a process-group kill on Windows; killing a process that left the process group on its own (for example with `setsid`).

## Spikes

All spikes ran on 2026-12-15 in `/tmp/spike-91/`, outside the worktree, with Node v26.4.0 on macOS and the pi 1.8.0 packages installed in the primary checkout's `node_modules`.

| #   | Spike                                                                                                                                                                            | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Read pi-agent-core `emitToolExecutionUpdate` and pi-coding-agent `tools/bash.js`                                                                                                 | pi emits `tool_execution_update` with the tool's `onUpdate` argument unchanged as `partialResult`. bash sends `{ content: [{ type: "text", text: <output so far> }], details }`, throttled. An extension tool gets the same `onUpdate` (`tool-definition-wrapper.js` passes it through). The driver drops these object updates (it checks for string or number only). Finding 1 holds.                                                                                                                                                 |
| 2   | Read `timeline-item.tsx`                                                                                                                                                         | A running tool row never shows `detail` (`inlineDetail = item.status === "error" ? item.detail : undefined`). So the renderer must change too, not only the driver.                                                                                                                                                                                                                                                                                                                                                                    |
| 3   | `execFile("bash", ["-lc", "sleep 41 & echo started; sleep 41"], { timeout: 1000 })` (`exec-spike2.mjs`, `exec-spike3.mjs`)                                                       | The callback fires after 1006 ms with signal SIGTERM, because Node destroys the streams on its own timeout. But both `sleep` processes are still alive afterwards (`pgrep` shows two). With a manual `child.kill("SIGTERM")` instead, `close` had not fired after 4 s and both children were alive. With execFile's `signal` option, the callback fired after 503 ms but both children were alive. Finding 3 holds with this detail: execFile's own timeout does end the call, but every way of ending it leaves the children running. |
| 4   | `execFile(..., { detached: true })` running `ps -o pid=,pgid= -p $$` (`exec-spike.mjs`)                                                                                          | The child's process group is the parent's. execFile ignores `detached`. Finding 4 holds.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 5   | `spawn("bash", ["-lc", "sleep 32 & echo started; sleep 32"], { detached: true })`, then `process.kill(-pid, "SIGTERM")` after 1 s                                                | `close` fired 1003 ms after start, stdout was `started\n`, and no `sleep 32` was left.                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 6   | Same with a child that ignores SIGTERM: `(trap '' TERM; sleep 33) & sleep 33`, SIGTERM to the group at 0.5 s, SIGKILL to the group at 2.5 s                                      | `close` fired right after the SIGKILL (2503 ms), and no `sleep 33` was left. So SIGTERM alone is not enough; the SIGKILL follow-up is needed.                                                                                                                                                                                                                                                                                                                                                                                          |
| 7   | `new ModelRegistry(await ModelRuntime.create(...))` with a `models.json` provider whose server never answers, then `registry.complete(model, ctx, { signal })` (`llm-spike.mjs`) | With an `AbortController` aborted after 500 ms, and with `AbortSignal.timeout(500)`, the call resolved (did not reject) after about 500 ms with `stopReason: "aborted"`, empty `content` and `errorMessage: "Request aborted after 503ms"`. Finding 5 holds. An aborted reply has no verdict, so it already fails, but the reason would not say why.                                                                                                                                                                                   |

## Decisions

### 1. `nodeExec`: own process group, kill the group

In `plugins/lifecycle/src/exec.ts`:

- `ExecResult` gets `killed?: "timeout" | "abort"`.
- The `Exec` options get `signal?: AbortSignal`.
- `nodeExec` uses `spawn(cmd, args, { cwd, env, detached: process.platform !== "win32", stdio: ["pipe", "pipe", "pipe"] })`. It collects stdout and stderr as strings and keeps at most the last 16 Mi characters (UTF-16 code units) of each. It writes `input` to stdin and ends stdin when `input` is given, as today.
- On normal end (`close`): the code is the exit code, or 1 when the process ended by a signal.
- On a spawn error (`error` event, for example ENOENT): resolve with code 1 and the error message as stderr, as today. Resolve only once.
- When `timeoutMs` (if above 0) passes or `signal` aborts: send SIGTERM to the group with `process.kill(-child.pid, "SIGTERM")`. If any process of the group is still running 2 seconds later, send SIGKILL to the group. Ignore ESRCH. Resolve once `close` has fired and no process of the group is left, or 1 second after the SIGKILL at the latest; in that case destroy stdout and stderr first (see Review fix round 1 in tasks.md). The result has code 124 and `killed: "timeout"`, or code 130 and `killed: "abort"`.
- If `signal` is already aborted when `nodeExec` is called, it spawns nothing and resolves with code 130 and `killed: "abort"`.
- On Windows (`process.platform === "win32"`) there is no `detached`, because it opens a console window there. The kill is `child.kill()` of the direct child only, followed by destroying the streams. This is the behaviour of today and is not tested.
- `withTools` passes `signal` through with the other options (it already spreads `options`).

### 2. `runChecks`: progress, stop, timeout text

In `plugins/lifecycle/src/gates.ts`:

- `export const CHECK_TIMEOUT_MS = 30 * 60 * 1000;`
- `export interface GateRun { signal?: AbortSignal; onProgress?: (text: string) => void }`.
- `runChecks(root, scenarios, exec, run: GateRun = {})`. Before each distinct command (skipped by the ledger or not), it calls `run.onProgress?.(\`Check ${n} of ${m}: ${command}\`)`. `m`is the number of distinct`verifiedBy`commands. It passes`signal: run.signal`and`timeoutMs: CHECK_TIMEOUT_MS`to`exec`.
- A run with `killed: "timeout"` gives the failure `Scenario "<name>" fails: \`<command>\` timed out after 30 minutes and was killed.` followed by the output tail.
- A run with `killed: "abort"` gives the failure `Scenario "<name>" fails: \`<command>\` was stopped.`. When `run.signal`is aborted,`runChecks` returns at once with the failures so far and runs no further command.
- `buildToPr(root, change, exec, approvedSpec, run: GateRun = {})` and `monitorEntry(root, exec, spec, run: GateRun = {})` pass `run` to `runChecks`. The other gate functions do not change.

### 3. `runGateCheck`: time limit and stop

In `plugins/lifecycle/src/gate-agent.ts`:

- `export const GATE_CHECK_TIMEOUT_MS = 10 * 60 * 1000;`
- `runGateCheck(kind, files, complete: (prompt: string, signal: AbortSignal) => Promise<string>, options: { signal?: AbortSignal; timeoutMs?: number } = {})`.
- It builds `limit = AbortSignal.timeout(options.timeoutMs ?? GATE_CHECK_TIMEOUT_MS)` and `signal = options.signal ? AbortSignal.any([options.signal, limit]) : limit`. It races `complete(prompt, signal)` against a promise that resolves when `signal` aborts.
- After the race: if `options.signal?.aborted`, the verdict is `unreadable("The independent check was stopped.")`. Else if `limit.aborted`, it is `unreadable("The independent check timed out after <N> minutes.")`, with N from the time limit. Else the reply is parsed as today. A thrown error is handled as today.
- 10 minutes is a decision for the user (see below). Today the check has no limit.

### 4. The lifecycle tools pass the signal and report progress

In `plugins/lifecycle/extensions/lifecycle.ts`:

- `gateAgent(ctx, kind, files, signal?: AbortSignal)` passes `signal` to `runGateCheck` in its options. Its `complete` callback passes the signal it receives into `ctx.modelRegistry.complete` options as `signal`.
- `scriptGate(p, stage, state, run: GateRun = {})` passes `run` to `buildToPr` and `monitorEntry`.
- A helper `progressTo(onUpdate)` returns `(text: string) => onUpdate?.({ content: [{ type: "text", text }], details: undefined })`.
- `check_gate` passes `{ signal, onProgress: progressTo(onUpdate) }` to `scriptGate`. If `signal.aborted` after the gate, it returns `The run was stopped. The gate was not checked to the end.`.
- `set_stage` passes `onUpdate` to `setStage(params, signal, ctx, onUpdate)`. `setStage` passes `{ signal, onProgress }` to `scriptGate`. Right after `scriptGate`, if `signal?.aborted`, it returns `The run was stopped. Stage stays <current stage>.`. Before the independent design check it calls `onProgress("Independent design check")`, before the scope check `onProgress("Independent scope check")`, and it passes `signal` to `gateAgent` in both. After each verdict, if `signal?.aborted`, it returns `The run was stopped. Stage stays <current stage>.`.
- `amend_contract` keeps calling `runChecks` and `gateAgent` without a signal or progress. Its check commands still get the process-group kill on timeout, and its independent check still gets the 10 minute limit.

### 5. The driver forwards object updates

In `packages/pi-sdk-driver/src/session-supervisor.ts`, case `tool_execution_update`: when `partialResult` is an object whose `content` is an array, join the `text` of every part with `type === "text"` with `"\n"`. If the result is not empty, send it as `text`. String and number updates stay as they are.

### 6. A running tool card shows the latest line

- `app-store-timeline.ts`, case `toolUpdated`: the row's `detail` becomes the last non-empty line of `event.text`, trimmed and shortened with the existing `truncate`. Without text it stays `progressLabel(event.progress)` as today. This keeps the row small: a bash update carries the whole output so far.
- `timeline-item.tsx`, `TimelineToolCallItem`: the header shows `detail` when the status is `error` (as today, with `timeline-tool__detail`) or `running` (with the classes `timeline-tool__detail timeline-tool__detail--progress`).
- `apps/desktop/src/styles/timeline.css`: `.timeline-tool__detail--progress` uses `var(--muted-strong)` instead of the error colour, on one line with an ellipsis (`white-space: nowrap; overflow: hidden; text-overflow: ellipsis`).

### Decisions made for the user

These were not asked. They are shown here so the user can change them on the approval card.

1. The independent design and scope checks get a time limit of 10 minutes.
2. On Windows, a timeout or Stop kills only the direct child process, as today. A process-group kill there needs other code (for example `taskkill /T`) and cannot be tested here.
3. `Check N of M` counts distinct check commands. A command that the check ledger skips still shows its line for a moment.
4. A running tool card shows only the last non-empty line of the latest update. For bash this is the latest output line, not the whole output.
5. `nodeExec` keeps the last 16 Mi characters of each output stream. Today `execFile` kills a command that prints more than 16 MiB and fails it.
6. A timed-out command reports code 124 and a stopped one code 130, as the `timeout` command and Ctrl-C do in a shell.

## Review bar

The scenario checks prove, on macOS or Linux: that `nodeExec` kills the whole process group on a timeout and on a stop, also a child that ignores SIGTERM, and resolves while that child held stdout open; that a check killed by its timeout fails its scenario with a message that says it timed out; that `set_stage` and `check_gate` report `Check N of M: <command>` for each check and `Independent design check` and `Independent scope check`, in order; that Stop ends `set_stage` and `check_gate` during a check command, during the independent design check and during the independent scope check within 5 seconds, leaves no process of the check commands, keeps the task state, says the stage stays, and passes the stop to the model call of each independent check; that `runGateCheck` fails on its time limit and on a stop with a reason that says which; and, in the real Electron app with real pi and the scripted provider, that a running bash card shows its latest output line, replaces it on each update, and drops it when the tool succeeds.

They do not prove: Windows; the look of the progress line (colour, ellipsis); the real 30 minute and 10 minute values (constants); that a real provider's HTTP request ends on Stop (spike 7 shows pi's `complete` honours the signal); a process that left the group with `setsid`; progress in the `monitor` gate (it shares `scriptGate` and `runChecks` with the pr gate, which is proven). The proposal claims none of these beyond what is proven. These are accepted risks.

## Risks / Trade-offs

- [A check command that starts its own process group or session survives the kill and may hold stdout open] -> `nodeExec` resolves at most 1 second after the SIGKILL and destroys the streams, so the gate never hangs. The process itself may live on. This is rare for test commands.
- [`detached` processes do not get the terminal's Ctrl-C when pi runs in a terminal] -> pi's own Stop now reaches them through the signal. A hard kill of pi may leave a running check behind, as it can today.
- [Every bash output update now crosses the driver and the timeline] -> pi already throttles bash updates, and the timeline keeps one line per row. The app already defers `toolUpdated` publishes (`streaming-ui-publisher.ts`).
