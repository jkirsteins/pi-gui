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
