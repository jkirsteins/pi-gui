## 1. Progress facts and line

- [x] 1.1 Write `plugins/lifecycle/test/progress.test.ts` with the tests "the progress line shows time in stage, scenarios, last commit, gate tries and quiet time", "a task without recorded times shows what is known", "runs on other code do not count" and "a check that failed on three code versions is named, one that passed since is not". Use a temp git repository with an `openspec/changes/<name>/specs/x/spec.md` that has the needed scenarios, write `checks.json` through `recordRun`, and set commit times with `GIT_COMMITTER_DATE`. Call `readProgressFacts` with `nodeExec`, then `progressLine` with a fixed `now`. For the repeat-failure test, make trees t1 to t5 with five commits that change a file outside `openspec/`. See each test fail with its `Verified by` command.
- [x] 1.2 Add `at` to `CheckRun` and `readLedger` in `src/ledger.ts`, and pass `at: Date.now()` from `runChecks` in `src/gates.ts` (design decisions 3). Add `stageEnteredAt` and `gateTries` to `TaskState` and `readState` in `src/state.ts` (decision 1).
- [x] 1.3 Write `src/progress.ts` as design decisions 4 to 7 say. The four tests pass with their `Verified by` commands. Commit with the OpenSpec change folder, push, and open a draft pull request against `jk`.

## 2. Stage time and gate tries

- [x] 2.1 Write `plugins/lifecycle/test/lifecycle-progress.test.ts` with the test "gate tries are counted in the stage and reset when the stage changes". Use `harness()` from `test/support/harness.ts` without `pushed` for the failing calls, then add a remote and push as the `pushed` option does. See it fail.
- [x] 2.2 Write `stageEnteredAt` and `gateTries` in `extensions/lifecycle.ts` as design decision 2 says. The test passes. Commit and push.

## 3. Status line and refresh

- [x] 3.1 Extend `test/support/harness.ts`: record every `ctx.ui.setStatus` text in a `statuses` list it returns, add `shutdown()` that runs the `session_shutdown` handlers, and count calls of `modelRegistry.complete` in `prompts` as today.
- [x] 3.2 Add the tests "the status line refreshes each minute and after a gate, and stops at shutdown" and "showing progress runs no check, calls no model and sends no message" to `lifecycle-progress.test.ts`. Use `mock.timers.enable({ apis: ["setInterval"] })` and, after each `tick`, wait until the async refresh has set a status (poll `statuses` for up to 5 seconds). Use a harness whose branch is committed but not pushed, so `check_gate` records runs and `set_stage` to pr fails on the push check. Set the usage warning with `setDockWarning(sessionId, ...)` before the last refresh. For the marker test, the scenario's `Verified by` is `touch <tmp marker>; false`. See both fail.
- [x] 3.3 Add `refreshProgress`, the timer and the `session_shutdown` handler in `extensions/lifecycle.ts` (design decision 8). Both tests pass with their `Verified by` commands.
- [x] 3.4 Update existing tests that assert a status of exactly `Stage: <label>` (for example in `lifecycle-setup-offer.test.ts`) so they assert that the status starts with `Stage: <label>`. Keep their test names. Run the whole lifecycle suite: `node --test "plugins/lifecycle/test/**/*.test.ts"`. Commit and push.
