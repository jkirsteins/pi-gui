## 1. nodeExec kills the process group

- [x] 1.1 Write `plugins/lifecycle/test/exec.test.ts` with the test "a timeout or a stop kills the whole process group of the command". Give the command a unique sleep time as a marker, so `pgrep -f "sleep <marker>"` finds only its processes: `(trap '' TERM; sleep 60.<pid>) & echo started; sleep 60.<pid>`. A spike showed this finds 4 processes while it runs, 2 after SIGTERM to the group, and 0 after SIGKILL. Run it once with `timeoutMs: 500` and once with an `AbortController` aborted after 500 ms. Assert the time, code, stdout, `killed`, and that `pgrep -f <marker>` finds nothing. Kill leftovers in a `finally`. Run it with its `Verified by` command and see it fail.
- [x] 1.2 Change `nodeExec` and `ExecResult` in `plugins/lifecycle/src/exec.ts` as design decision 1 says. The test passes with its `Verified by` command, and the whole lifecycle suite passes: `node --test "plugins/lifecycle/test/**/*.test.ts"`. Commit with the OpenSpec change folder, push, and open a draft pull request against `jk`.

## 2. runChecks reports progress, stops and says when a check timed out

- [x] 2.1 Add the test "a check killed by its timeout fails and says it timed out" to `plugins/lifecycle/test/gates.test.ts`. Use the existing pushed-repository setup of "build fails on the scenario whose check fails and shows its output", with an exec that passes `git` and `gh` on as that test does and answers the `bash` check command with `{ code: 124, stdout: "", stderr: "", killed: "timeout" }`. Assert the gate fails and a failure names the scenario and matches `/timed out after 30 minutes/`. See it fail.
- [x] 2.2 Add `CHECK_TIMEOUT_MS`, `GateRun` and the `run` parameter to `runChecks`, `buildToPr` and `monitorEntry` in `plugins/lifecycle/src/gates.ts` (design decision 2). The test passes with its `Verified by` command. Commit and push.

## 3. runGateCheck has a time limit and honours Stop

- [x] 3.1 Add the test "an independent check that times out or is stopped fails" to `plugins/lifecycle/test/gate-agent.test.ts`, with a `complete` that records its signal and returns a promise that never settles. See it fail.
- [x] 3.2 Change `runGateCheck` in `plugins/lifecycle/src/gate-agent.ts` (design decision 3). The new test and the existing `gate-agent.test.ts` tests pass. Commit and push.

## 4. set_stage and check_gate report progress and stop

- [x] 4.1 Extend `plugins/lifecycle/test/support/harness.ts`: `call(name, params, hasUI?, run?: { signal?: AbortSignal; onUpdate?: (update: { content: { type: string; text: string }[] }) => void })` passes `run.signal` (or a fresh signal as today) and `run.onUpdate` to `execute`. Add an option `gateHang?: boolean`: then the fake `modelRegistry.complete` records `options.signal` in a list the harness returns (`gateSignals`) and returns a promise that settles only when that signal aborts.
- [x] 4.2 Write `plugins/lifecycle/test/lifecycle-gate-runs.test.ts` with the tests "set_stage and check_gate report each gate step as it starts" and "stop ends a gate run, keeps the stage and leaves no process". Follow `lifecycle-monitor.test.ts` for a pushed task with a change, its commits and pushes. For the stop test, give each check command a unique marker for `pgrep -f`, abort with an `AbortController` once `pgrep` finds the first command running, and measure the time from the abort to the reply. For the design and scope check parts, use a harness with `gateHang: true`, abort once `gateSignals` has a new entry, and assert that entry is aborted. For the scope part, the change's check commands are `true`, and everything is committed and pushed, so the script gate passes and the scope check runs. See both tests fail.
- [x] 4.3 Wire `lifecycle.ts` as design decision 4 says. Both tests pass with their `Verified by` commands, and the whole lifecycle suite passes. Commit and push.

## 5. Tool cards show live progress

- [x] 5.1 Write `apps/desktop/tests/core/tool-progress.spec.ts` with the test "a running bash card shows its latest output line". Use `startStopWorkRig` from `apps/desktop/tests/helpers/stop-work-rig.ts`: the scripted model replies with a `bash` tool call whose command runs `echo "step one"`, waits for a file `a` in a temp folder (as `blockingCommand` waits), runs `echo "step two"`, and waits for a file `b`; after the tool result it replies with text. Send a prompt in a new thread, then check the bash row (`.timeline-tool` whose label holds the command) at each step. Run it with its `Verified by` command and see it fail.
- [x] 5.2 Change the driver (design decision 5), the timeline and the tool row with its CSS (design decision 6). The test passes with its `Verified by` command. Run `pnpm typecheck` and `pnpm lint`, and the existing core spec `apps/desktop/tests/core/tool-output-images.spec.ts`. Commit and push.

## Review fix round 1

- [x] R1.1 (finding 1, rule 1, reproduced: a SIGTERM-ignoring background `sleep` with stdio redirected survives timeout and Stop) Kill until the process group is empty.
  - Contract change: the requirement "A check command is killed with its whole process group" and the scenario "A timeout or a stop kills the whole process group of the command" in `specs/gate-runs/spec.md` are already reworded by the designer. Commit these spec edits with this fix. The `Verified by` command stays the same.
  - Test first: in `plugins/lifecycle/test/exec.test.ts`, test "a timeout or a stop kills the whole process group of the command", change the command in `run` to `(trap '' TERM; sleep ${marker}) & (trap '' TERM; exec sleep ${marker}) </dev/null >/dev/null 2>&1 & echo started; sleep ${marker}`. Keep every assertion. It fails today: `close` fires after SIGTERM because the redirected child does not hold stdout, `finish` clears the SIGKILL timer, and `pgrep` still finds the redirected `sleep`.
  - Fix in `nodeExec` (`plugins/lifecycle/src/exec.ts`):
    - Add `const groupAlive = (): boolean` that returns false on Windows or when `child.pid` is undefined; otherwise calls `process.kill(-child.pid, 0)` and returns true, or returns false when it throws (ESRCH). A spike showed `process.kill(-pid, 0)` throws ESRCH once the group is empty and succeeds while the redirected `sleep` lives, also after `close` fired.
    - Add `let closed = false;`. In the `close` handler: set `closed = true`; if `killed` is not set, `finish({ code: code ?? 1, stdout, stderr })` as today; if `killed` is set, call `settleKilled()`.
    - Add `function settleKilled()`: if `closed && !groupAlive()`, `finish(killedResult())`.
    - In `kill(reason)`: after the SIGTERM, start `const poll = setInterval(settleKilled, 100)` and push it to a separate array `intervals` that `finish` clears with `clearInterval`. Change the 2 second timer: if `groupAlive()`, send SIGKILL to the group; then call `settleKilled()`; keep the 1 second timer that destroys the streams and finishes with `killedResult()`.
    - Windows keeps today's behaviour: `groupAlive()` is false there, so the call finishes on `close`.
  - Run the test with its `Verified by` command, and the whole lifecycle suite: `node --test "plugins/lifecycle/test/**/*.test.ts"`.

- [x] R1.2 (finding 2, rule 1, reproduced: Stop during a check took 6 s with a slow `git status`) Skip the ledger after a stopped check.
  - No contract change.
  - Test first: in `plugins/lifecycle/test/gates.test.ts`, add the test "a stopped check runs no git command after it". Use `worktree(twoChecks)` and an exec wrapper around `fake(pushed, calls)` that, for the command `bash -lc npm test -- one`, returns `{ code: 130, stdout: "", stderr: "", killed: "abort" }` after it aborts a local `AbortController`. Call `runChecks(root, scenarios, exec, { signal: controller.signal })` with the scenarios of `parseChange(changeDir(root, "c1"))`. Assert that no entry of `calls` after the `npm test -- one` entry starts with `git`, and that the failures say `was stopped`. It fails today because `codeState` runs `git status` after the stopped command.
  - Fix in `runChecks` (`plugins/lifecycle/src/gates.ts`): right after `result = await exec("bash", ...)`, if `result.killed === "abort" || run.signal?.aborted`, push `Scenario "<name>" fails: \`<command>\` was stopped.` and `return failures` at once, before `codeState`. Remove the `&& result.killed !== "abort"` part of the `recordRun` condition, as it is no longer reachable.
  - Run the new test and the lifecycle suite.

- [x] R1.3 (finding 4, rule 3, mutation passed: buffered updates still passed) Prove each update is sent before its step runs.
  - No contract change; test only.
  - In `plugins/lifecycle/test/lifecycle-gate-runs.test.ts`, test "set_stage and check_gate report each gate step as it starts": make a temp folder `marks` with `mkdtempSync` outside the worktree. Use the check commands `touch <marks>/one` and `touch <marks>/two` (absolute, quoted with `JSON.stringify`). Change `texts(updates)` so each update pushes `` `${text} | ${seen()}` `` where `seen()` lists which of `one`, `two` exist in `marks` (comma-joined, sorted, empty string for none) and `prompts=${h.prompts.length}`. Remove both files before each tool call. Expected:
    - set_stage build: `["Independent design check | | prompts=0"]`
    - check_gate pr: `["Check 1 of 2: touch .../one | | prompts=1", "Check 2 of 2: touch .../two | one | prompts=1"]`
    - set_stage pr: the same two lines, then `"Independent scope check | one,two | prompts=1"`.
  - With the reviewer's buffering mutation every line would show both files and the later prompt count, so the test fails. Run it with its `Verified by` command.

- [x] R1.4 (finding 5, rule 3, mutation passed) In `plugins/lifecycle/test/gates.test.ts`, test "a check killed by its timeout fails and says it timed out", replace `assert.match(r.failures.join("\n"), /two/)` with `assert.match(r.failures.join("\n"), /Scenario "two" fails/)`. No contract change. Run it with its `Verified by` command.

- [x] R1.5 (finding 6, rule 3, mutation passed: `display: none` still passed) In `apps/desktop/tests/core/tool-progress.spec.ts`, after each `toHaveText("step one")` and `toHaveText("step two")`, add `await expect(progress).toBeVisible();`. No contract change. Run it with its `Verified by` command.

Refuted:
- Finding 3 (`keepTail` caps UTF-16 code units, not bytes): no rule met. No requirement or scenario states an output cap; only design decision 5 mentions it, and the review bar does not cover it. The cap is still fixed (16 Mi code units, at most 32 MiB of memory per stream), so output cannot grow without bound, and the purpose (no failure past 16 MiB as `execFile` had) holds. Not a material consequence (rule 2). The designer corrected the design wording to "16 Mi characters"; no code change.
