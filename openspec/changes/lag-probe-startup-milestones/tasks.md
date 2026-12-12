## 1. Milestone records in the probe core

- [x] 1.1 Write the unit test "milestones carry their offset from process start and are kept once per name" in `apps/desktop/tests/unit/lag-probe.spec.ts`, as the scenario describes. Use the fake clock, timers and sink helpers the file already has; add `processStartAt: 1000` to the test's start info. Run it and see it fail.
- [x] 1.2 In `lag-probe-format.ts`, add the milestone constants, types and `LagMilestoneRecord`, add `processStartAt?` to `LagStartRecord`, add `LagMilestoneRecord` to `LagRecord`, and accept renderer `milestone` records in `decodeRendererBatch`, all as `design.md` "Record format" says.
- [x] 1.3 In `lag-probe-core.ts`, add `processStartAt` to `LagStartInfo`, add `LagProbe.milestone` and `LagProbe.beginSpan`, and route `milestone` records in `storeRendererBatch` to `probe.milestone`, as `design.md` "Probe core" says. Fix other unit tests in the file that build a `LagStartInfo` by adding `processStartAt`. Run the whole file `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts` and see it pass.
- [x] 1.4 Commit this change folder with the first scenario, then push and open the draft pull request against `jk`.

## 2. Report Startup section

- [x] 2.1 Create the fixture `apps/desktop/tests/fixtures/lag-probe/startup.jsonl` as `design.md` "Report" describes.
- [x] 2.2 Write the unit test "the report lists startup milestones and the blocks before the window was shown" in `apps/desktop/tests/unit/lag-report.spec.ts`. Cut the text from `## Startup` up to the next line that starts with `## `, trim it, and compare it with the expected text from `design.md`. Also assert that the report of `session.jsonl` does not contain `## Startup`. Run it and see it fail.
- [x] 2.3 Add the Startup section to `singleReport` in `lag-report.ts` as `design.md` "Report" says. Run the whole file `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-report.spec.ts` and see it pass, including "one recording is summarized" with `session.expected.md` unchanged.

## 3. Main and renderer milestones in the app

- [x] 3.1 Write the core test "startup milestones are recorded from process start" in `apps/desktop/tests/core/lag-probe.spec.ts`, as the scenario and `design.md` "Tests" describe.
- [x] 3.2 Add `milestone` and `beginSection` to `lag-probe-active.ts`, and pass `processStartAt` in `startLagProbe()` in `lag-probe.ts`, as `design.md` "Main process" says.
- [x] 3.3 In `main.ts`, add the four main milestones: step 1 and step 6 (only the `milestone("store-ready")` line) of the startup list, and the two lines in `createWindow()`, as `design.md` "Main process" says.
- [x] 3.4 Add `RendererLagProbe.milestone` in `lag-probe-renderer-core.ts`, and the paint observer, listeners and `invoke` wrapper in `lag-probe-preload.ts` with the new `LagProbePreloadChannels` parameter; update the call in `preload.ts`. Follow `design.md` "Renderer".
- [x] 3.5 Run `pnpm --dir apps/desktop run build`, then the scenario's command, and see it pass. Also run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts` and see every test in the file pass, including "the app records nothing when the probe is off".

## 4. Named startup sections

- [x] 4.1 Write the core test "a block during startup is attributed to its startup section" in `apps/desktop/tests/core/lag-probe.spec.ts`, as the scenario and `design.md` "Tests" describe. Run it and see it fail.
- [x] 4.2 Add `blockStartupForTest()` to `lag-probe.ts`, and in `main.ts` add the startup spans: steps 2 to 9 of the startup list in `design.md` "Main process".
- [x] 4.3 Run the scenario's command and see it pass. Run the whole `apps/desktop/tests/core/lag-probe.spec.ts` file again.

## 5. Docs and checks

- [x] 5.1 In `apps/desktop/README.md`, section "Measuring lag", add one sentence: the report of one recording has a Startup section that gives each startup milestone's time from process start and the blocks before the window was shown.
- [x] 5.2 Run `pnpm --dir apps/desktop run typecheck` and `pnpm check` and fix what fails.

## Review fix round 1

Contract change: scenario 2 ("startup milestones are recorded from process start") and scenario 4 ("the report lists startup milestones and the blocks before the window was shown") are reworded in `specs/lag-probe/spec.md`. Their `Verified by` commands are unchanged. Commit the spec and design.md edits of this round together with the fixes below.

- [x] R1.1 Finding: the startup block hook runs for any non-empty `PI_APP_TEST_MODE`. Accepted. The requirement says "test mode only", and `resolveAppTestMode` in `apps/desktop/electron/main.ts` accepts only `foreground` and `background`.
  - Test first: in `apps/desktop/tests/unit/lag-probe.spec.ts`, add `test("the startup block hook runs only in the app's test modes", ...)`. Import `startupBlockMs` from `../../electron/diagnostics/lag-probe` (this import works in the unit runner; checked). Assert: `startupBlockMs({ PI_APP_TEST_STARTUP_BLOCK_MS: "120" })` is 0; `startupBlockMs({ PI_APP_TEST_MODE: "0", PI_APP_TEST_STARTUP_BLOCK_MS: "120" })` is 0; `startupBlockMs({ PI_APP_TEST_MODE: "1", PI_APP_TEST_STARTUP_BLOCK_MS: "120" })` is 0; `startupBlockMs({ PI_APP_TEST_MODE: "background", PI_APP_TEST_STARTUP_BLOCK_MS: "120" })` is 120; `startupBlockMs({ PI_APP_TEST_MODE: "foreground", PI_APP_TEST_STARTUP_BLOCK_MS: "120" })` is 120; `startupBlockMs({ PI_APP_TEST_MODE: "background", PI_APP_TEST_STARTUP_BLOCK_MS: "x" })` is 0. It fails before the fix because `startupBlockMs` does not exist yet (and the old check treats `"0"` and `"1"` as test mode).
  - Fix: in `apps/desktop/electron/diagnostics/lag-probe.ts`, add the exported functions `isAppTestMode(env: NodeJS.ProcessEnv): boolean` and `startupBlockMs(env: NodeJS.ProcessEnv): number`, and rewrite `blockStartupForTest()` to use `startupBlockMs(process.env)`, exactly as the snippet in `design.md` "Main process" shows. In `testIntervalMs()`, replace `if (!process.env.PI_APP_TEST_MODE) return undefined;` with `if (!isAppTestMode(process.env)) return undefined;`, so the file has one test-mode rule. Leave `main.ts` unchanged.
  - Run the new test, then the whole `apps/desktop/tests/unit/lag-probe.spec.ts`.

- [x] R1.2 Finding: the report test cannot tell filtering by block start from filtering by block end, and the heading order check passes when `## Recording` is missing. Accepted. Both early fixture blocks end before `window-shown`, so a report filtering on `at < window-shown` gives the same text. `indexOf` returns -1 for a missing heading, which is less than any index.
  - Fixture: in `apps/desktop/tests/fixtures/lag-probe/startup.jsonl`, replace the renderer block line with `{"type":"block","at":1700000004850,"process":"renderer","delay":220,"sections":[["render:app",200]],"untagged":20,"busy":false,"focused":true,"windowId":1}`. Move that line after the `window-shown` milestone line so the file stays in time order. Change nothing else in the fixture.
  - Test: in `apps/desktop/tests/unit/lag-report.spec.ts`, test "the report lists startup milestones and the blocks before the window was shown":
    - change the last expected row to `"| renderer | 4630 | 220 | render:app 200, (untagged) 20 |"`;
    - replace `expect(output.indexOf("## Recording")).toBeLessThan(from);` with: `const recording = output.indexOf("\n## Recording\n"); const machineLoad = output.indexOf("\n## Machine load\n"); expect(recording).toBeGreaterThanOrEqual(0); expect(from).toBeGreaterThan(recording); expect(machineLoad).toBeGreaterThan(from);`.
  - Why it now catches the mutation: the renderer block starts at 4630 and ends at 4850, after `window-shown` at 4800. A report filtering on the block end leaves out that row and fails the exact text comparison. A report without `## Recording` fails `toBeGreaterThanOrEqual(0)`.
  - Do not change `lag-report.ts`; it already filters by `at - delay`. Run the whole `apps/desktop/tests/unit/lag-report.spec.ts`; "one recording is summarized" must still pass with `session.expected.md` unchanged.

- [x] R1.3 Finding: the core test accepts any number as the renderer milestones' window id. Accepted. `expect.any(Number)` accepts -1, while main stores `windows.windowForSender(event.sender).webContents.id` (`apps/desktop/electron/ipc/register-desktop-ipc.ts:338`).
  - Test: in `apps/desktop/tests/core/lag-probe.spec.ts`, test "startup milestones are recorded from process start", after the milestones are polled, read `const windowIds = await harness.electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((window) => window.webContents.id));` and assert `expect(windowIds).toHaveLength(1);`. Replace `expect(byName.get(name)?.windowId, name).toEqual(expect.any(Number));` with `expect(byName.get(name)?.windowId, name).toBe(windowIds[0]);`. Take `harness` from the scene argument of `withProbe`.
  - No product change. Run `pnpm --dir apps/desktop run build`, then the scenario's command.

- Refuted finding: "the explicit end calls for startup.store, startup.services, startup.owners and startup.ipc are reached only on success". A synchronous exception in any startup step rejects the `app.whenReady().then(...)` promise, and its `.catch` calls `app.exit(1)` (`apps/desktop/electron/main.ts:1612-1613`). The probe writes its summary and pending records only in `probe.shutdown()`, which runs only from the `will-quit` handler (`apps/desktop/electron/diagnostics/lag-probe.ts:122-124`). Electron's `app.exit` does not emit `before-quit` or `will-quit`. Spike `/tmp/lag-spike-255-exit/` (Electron 37.10.3): an app that throws in its ready callback and calls `app.exit(1)` from the catch logged `ready` and `catch -> app.exit(1)`, and logged neither `before-quit` nor `will-quit`. A section ended in a `finally` would sit in memory and never reach the recording. The reviewer's repro called `probe.shutdown()` by hand, which the app never does on this path. No scenario covers a failing startup, and the design chose begin and end lines on purpose (`design.md` "Main process"). No change.

## Review fix round 2

No contract change. The scenario already requires a `## Startup` heading; only the test fails to check it.

- [x] R2.1 Finding: the Startup test finds the heading with `indexOf("## Startup")`, which also matches inside `### Startup`, so a report with a level-three heading passes. Accepted. In `apps/desktop/tests/unit/lag-report.spec.ts`, test "the report lists startup milestones and the blocks before the window was shown", replace the line `const from = output.indexOf("## Startup");` with these three lines:
  ```ts
  const heading = output.indexOf("\n## Startup\n");
  expect(heading, "a level-two Startup heading").toBeGreaterThanOrEqual(0);
  const from = heading + 1;
  ```
  Change nothing else in the test. `from` still points at the `#` that starts `## Startup`, so the body slice, the exact text comparison and the heading-order checks work as before. Why it fails before the fix and passes after: with the report heading changed to `### Startup`, the old `indexOf` returned a position one character into `### Startup` and every assertion passed; the new search needs a line that is exactly `## Startup`, so it returns -1 and the new assertion fails. Checked on sample strings: the real heading is accepted and `### Startup` is rejected. Do not change `lag-report.ts`. Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-report.spec.ts` and see every test pass.
