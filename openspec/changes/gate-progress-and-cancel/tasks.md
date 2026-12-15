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

- [ ] 4.1 Extend `plugins/lifecycle/test/support/harness.ts`: `call(name, params, hasUI?, run?: { signal?: AbortSignal; onUpdate?: (update: { content: { type: string; text: string }[] }) => void })` passes `run.signal` (or a fresh signal as today) and `run.onUpdate` to `execute`. Add an option `gateHang?: boolean`: then the fake `modelRegistry.complete` records `options.signal` in a list the harness returns (`gateSignals`) and returns a promise that settles only when that signal aborts.
- [ ] 4.2 Write `plugins/lifecycle/test/lifecycle-gate-runs.test.ts` with the tests "set_stage and check_gate report each gate step as it starts" and "stop ends a gate run, keeps the stage and leaves no process". Follow `lifecycle-monitor.test.ts` for a pushed task with a change, its commits and pushes. For the stop test, give each check command a unique marker for `pgrep -f`, abort with an `AbortController` once `pgrep` finds the first command running, and measure the time from the abort to the reply. For the design and scope check parts, use a harness with `gateHang: true`, abort once `gateSignals` has a new entry, and assert that entry is aborted. For the scope part, the change's check commands are `true`, and everything is committed and pushed, so the script gate passes and the scope check runs. See both tests fail.
- [ ] 4.3 Wire `lifecycle.ts` as design decision 4 says. Both tests pass with their `Verified by` commands, and the whole lifecycle suite passes. Commit and push.

## 5. Tool cards show live progress

- [ ] 5.1 Write `apps/desktop/tests/core/tool-progress.spec.ts` with the test "a running bash card shows its latest output line". Use `startStopWorkRig` from `apps/desktop/tests/helpers/stop-work-rig.ts`: the scripted model replies with a `bash` tool call whose command runs `echo "step one"`, waits for a file `a` in a temp folder (as `blockingCommand` waits), runs `echo "step two"`, and waits for a file `b`; after the tool result it replies with text. Send a prompt in a new thread, then check the bash row (`.timeline-tool` whose label holds the command) at each step. Run it with its `Verified by` command and see it fail.
- [ ] 5.2 Change the driver (design decision 5), the timeline and the tool row with its CSS (design decision 6). The test passes with its `Verified by` command. Run `pnpm typecheck` and `pnpm lint`, and the existing core spec `apps/desktop/tests/core/tool-output-images.spec.ts`. Commit and push.
