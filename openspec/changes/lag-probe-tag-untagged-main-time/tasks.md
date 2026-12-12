## 1. Runtime message sections

- [ ] 1.1 Write the core test "runtime messages are timed by kind" in `apps/desktop/tests/core/lag-probe.spec.ts`, inside `test.describe("lag probe in the app")`. Use `summariesAfterQuit`. In the body, start a thread with `startThreadFromSurface(window, { prompt: "Say hello" })` and wait until `.timeline-item--assistant .message__content` with the text "Scripted answer." is visible, as the test "persistence, git, orchestration and probe work is timed" does. Then call `expectSections(main, ["runtime.receive:ready", "runtime.receive:response", "runtime.receive:call", "runtime.receive:event"])`, and assert that some key of `main.sections` starts with `runtime.receive:event:` and has `calls` of at least 1. Run the scenario's command and see it fail.
- [ ] 1.2 Add the listener section in `apps/desktop/electron/runtime/spawn-runtime.ts` and the delivery section in `RuntimeRouter.startProcess` in `apps/desktop/electron/runtime/runtime-families.ts`, as `design.md` "Runtime message sections" says. Run the scenario's command and see it pass.
- [ ] 1.3 Commit this change folder with the fix, then push and open the draft pull request against `jk`.

## 2. Garbage collection in the probe

- [ ] 2.1 Write the core test "garbage collection pauses in main are recorded" in `apps/desktop/tests/core/lag-probe.spec.ts`, inside the same `test.describe`. Use `summariesAfterQuit`. In the body, run in main through the scene's `harness.electronApp.evaluate` a loop that pushes 2 000 000 objects `{ index: i, text: "x" + i }` into an array and replaces the array with a new empty one every 100 000 items. Then assert that `main.gc` is defined, `main.gc.count` is more than 0 and `main.gc.total` is more than 0, and that some key of `main.sections` starts with `gc:`. Run the scenario's command and see it fail.
- [ ] 2.2 In `lag-probe-format.ts`, add the optional `gc` field to `LagSummaryRecord`. In `lag-probe-core.ts`, add `LagProbe.gcPause` and the `gc` field in `summarize()`. In `lag-probe.ts`, add the observer and its `disconnect()` in the `will-quit` listener. Follow `design.md` "Garbage collection".
- [ ] 2.3 Run `pnpm --dir apps/desktop run build`, then the scenario's command, and see it pass.
- [ ] 2.4 Commit and push.

## 3. Report line

- [ ] 3.1 Write the unit test "the report shows garbage collection in main" in `apps/desktop/tests/unit/lag-report.spec.ts`. Build the runs in the test as `ReportRun` objects and call `renderLagReport` directly. Each run has a `start` record (copy the fields from the first line of `apps/desktop/tests/fixtures/lag-probe/session.jsonl`) and main `summary` records with the `gc` values of the scenario. For the three runs, give each run one main summary with the scenario's count, total and max, and a `workload` with `phases: []`. Check the two lines of the scenario. Also check that `await report(join(fixtures, "session.jsonl"))` has no line starting with `Garbage collection in main`. Run the scenario's command and see it fail.
- [ ] 3.2 Add the line in `lag-report.ts` as `design.md` "Report" says. Run the whole file `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-report.spec.ts` and see it pass, with `session.expected.md` unchanged.
- [ ] 3.3 Commit and push.

## 4. Checks

- [ ] 4.1 Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts` and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts` and see every test pass.
- [ ] 4.2 Run `pnpm --dir apps/desktop run perf:lag-workload --runs 1 --size smoke --force --out /tmp/t278-check-1` (a new folder outside the worktree). Use the smoke size: the full size fails on jk at its sidebar step, and TASK-281.3 owns that fix. Do not edit `apps/desktop/tests/perf/lag-workload.spec.ts`. Check that `report.md` says the probe overhead in main is within budget, and that it has the garbage collection line.
- [ ] 4.3 In `apps/desktop/README.md`, section "Measuring lag", add one sentence: main times runtime messages as `runtime.receive:<kind>` and records garbage collection pauses as `gc:<kind>`, and the report has a garbage collection line for main.
- [ ] 4.4 Run `pnpm --dir apps/desktop run typecheck` and `pnpm check` and fix what fails.
