# Tasks

Write each scenario's test first, see it fail, then implement, then run its `Verified by` command. Commit and push after each passing scenario.

## 1. Format and probe core (no Electron)

- [ ] 1.1 Create `apps/desktop/electron/diagnostics/lag-probe-format.ts`: record types (`start`, `block`, `frame`, `interaction`, `summary`, `load`, `suspend`, `resume`, `end`, all with `type` and `at`), format version 1, the busy rule (other programs above 50% of machine CPU), file name pattern, and a decoder for renderer batches. No Electron imports
- [ ] 1.2 Create `apps/desktop/electron/diagnostics/lag-probe-core.ts`: `createLagProbe({ enabled, clock, timers, sink, cpu, process })` with `section(tag, fn)`, a section stack for self time, the 50 ms drift timer, block attribution clipped to the tick window (at most 30 sections, untagged rest), 30 s summaries, 5 s flush, suspend/resume, own-time accounting and the start-up calibration of 10,000 empty sections; a disabled probe returns `fn()` directly and schedules nothing. A `tagMethods(object, prefix)` proxy and an `ipcMain`-shaped wrapper both use `section`
- [ ] 1.3 In `apps/desktop/tests/unit/lag-probe.spec.ts` write and pass: "a disabled probe starts no timers and runs sections directly", "section wrappers time handlers and methods under their names", "block attribution clips sections to the tick window", "a system suspend does not count as a block", "blocks carry the busy flag of the latest load sample", "the probe's work is bounded in a simulated hour"
- [ ] 1.4 Add recording retention (newest 20, own pattern only) to the core's file setup; write and pass "old recordings are pruned and other files are kept"
- [ ] 1.5 Add the renderer probe core (same timer and block shape, visibility handling, 10 s sleep rule, render spans with nested self time, frame and interaction records, batching) in `apps/desktop/electron/diagnostics/lag-probe-renderer-core.ts`; write and pass "a hidden window makes no blocks"

## 2. Main-process wiring

- [ ] 2.1 Create `apps/desktop/electron/diagnostics/lag-probe.ts`: read `PI_GUI_LAG_PROBE === "1"` once at startup; when on, open the recording in `app.getPath("userData")/lag-probe`, wire `powerMonitor`, `os.loadavg`, `os.cpus`, `app.getAppMetrics`, `monitorEventLoopDelay`, focused-window state and a synchronous final flush with the `end` record on `will-quit`; export a module-level `section` that is a direct call when off; when `PI_APP_TEST_MODE` is set, honour `PI_APP_TEST_LAG_PROBE_INTERVAL_MS` for the flush, load and summary intervals
- [ ] 2.2 Create `apps/desktop/electron/diagnostics/lag-probe-ipc.ts` that wraps `ipcMain.handle` and `ipcMain.on` when the probe is on; call it in `main.ts` before `registerDesktopIpc`; add it to the raw-`ipcMain` allowlist in `scripts/ipc-main-frame-boundary.test.mjs` with its reason; register the renderer batch channel (new `desktopIpc` entry) in `register-desktop-ipc.ts` only when on, decoding each batch
- [ ] 2.3 Add sections: `state.emit` (`DesktopAppStore.emit`), `state.project` (`projectStateForView`), `state.refresh` (synchronous steps of `refreshState`), `state.push` (every `pi-gui:state-changed` send in `WindowOwner`), `transcript.build`, `transcript.push` (`publishTranscript` patch and send), `session-event:<type>` (synchronous apply steps of `handleSessionEvent`), `ui-state.write`, `git.capture` (`TurnCheckpointStore.capture`, `recordBoundary`), `orchestration.project`, `workspace.sync`, `probe.flush`; wrap the `PiSdkDriver` instance (`driver:<method>`) and the `JsonCatalogStore` method groups (`catalog:<group>.<method>`) with `tagMethods` where `app-store.ts` creates them, before the store is passed to the driver and worktree manager
- [ ] 2.4 Pass `--pi-gui-lag-probe` in the window's `additionalArguments` when on
- [ ] 2.5 In `apps/desktop/tests/core/lag-probe.spec.ts` write and pass: "the app records nothing when the probe is off", "a block inside a state push is attributed to it", "an untagged block is recorded as untagged", "IPC, driver, catalog and state work is timed", "persistence, git, orchestration and probe work is timed" (with the scripted model server), "the main summary has event-loop delay and probe cost", "load samples are recorded". Wait on the recording file with `expect.poll`, never on fixed sleeps; assert only lower bounds on durations the test controls

## 3. Renderer wiring

- [ ] 3.1 In `electron/preload.ts`, when `process.argv` has the flag, install the renderer probe core: wrap listeners registered with `ipcRenderer.on` in `ipc:<channel>` sections, observe `long-animation-frame` and `event` (threshold 100 ms for records), send batches every 5 s, and expose `piApp.lagProbe = { enabled: true, renderSection(tag, start, end) }`; add the optional `lagProbe` member to `PiDesktopApi` in `contracts/ipc.ts`
- [ ] 3.2 Add `apps/desktop/src/lib/lag-probe.ts` with `useRenderSection(tag)` and use it in `App`, `Sidebar`, `ConversationTimeline` and the composer panel (`render:app`, `render:sidebar`, `render:timeline`, `render:composer`); confirm `pnpm check:architecture` passes
- [ ] 3.3 Add `seedLongSessionFixture` (a pi session file with many message pairs) to `tests/helpers/electron-app.ts`
- [ ] 3.4 In `tests/core/lag-probe.spec.ts` write and pass: "the probe turned on writes a start record", "a closed app leaves a complete recording", "a block inside a pushed IPC listener is attributed to its channel", "render and transcript sections are recorded", "a slow key press is recorded with its target", "a slow frame is recorded with its script time"

## 4. Report

- [ ] 4.1 Create `apps/desktop/electron/diagnostics/lag-report.ts` (pure summarizer: overhead line, machine load, calm/busy split, proportional attribution, top 15 sources with count/total/p50/p95/max, event-loop delay, busiest sections, slow frames, slow interactions, per-phase table from `workload.json`, per-run rows and medians)
- [ ] 4.2 Create `apps/desktop/scripts/lag-probe/report-cli.ts` and the `lag-report` script in `apps/desktop/package.json` (`jiti scripts/lag-probe/report-cli.ts`); `--latest` defaults to the platform user data folder for app name `pi`
- [ ] 4.3 Check in fixtures under `apps/desktop/tests/fixtures/lag-probe/`: `session.jsonl`, `session.expected.md`, `over-budget.jsonl`, and `runs/run-1..3/` (recording and `workload.json` each, main blocked totals 400, 900 and 600 ms)
- [ ] 4.4 In `apps/desktop/tests/unit/lag-report.spec.ts` write and pass: "the report states the overhead and flags it over budget", "one recording is summarized", "several runs get per-run rows and medians", "the report command writes a file, finds the latest recording and rejects bad input"

## 5. Packaged app

- [ ] 5.1 Write `apps/desktop/tests/production/packaged-lag-probe.spec.ts` (macOS only: `open -n -a <release app> --env PI_GUI_LAG_PROBE=1 --env PI_APP_USER_DATA_DIR=<tmp> --env PI_APP_TEST_MODE=background`, poll for the `start` record, end the process by its pid) and the `test:prod:packaged-lag-probe` script; pass "the packaged app started with open --env records"

## 6. Scripted workload

- [ ] 6.1 Extend `tests/helpers/scripted-openai-server.ts` with a paced streaming reply (`{ stream: string[], intervalMs }`)
- [ ] 6.2 Write `apps/desktop/tests/perf/lag-workload.spec.ts`: one run with the six phases and both sizes from design.md decision 9, reading size, output folder and user data folder from environment, writing `workload.json`, copying the recording next to it, and starting the `prevent-app-suspension` blocker as its only `electronApp.evaluate`; reuse `launchDesktop`, `makeGitWorkspace`, the stop-work rig's lifecycle worktree setup and `seedLongSessionFixture`; pass "a smoke run completes every phase with data from both processes"
- [ ] 6.3 Create `apps/desktop/scripts/lag-probe/workload.ts` (`runWorkload({ runs, size, force, out, label, sampleLoad, runOnce })` plus CLI: 3 s load sample, busy refusal with exit 2, `PI_GUI_LAG_WORKLOAD_LOAD_SAMPLE` override, per-run pre-run sample, noisy marking, report) and the `perf:lag-workload` script (`pnpm build && jiti scripts/lag-probe/workload.ts`)
- [ ] 6.4 In `apps/desktop/tests/unit/lag-workload.spec.ts` write and pass: "the default is three runs with medians", "a forced run on a busy machine is marked noisy", "a run that gets busy midway is marked noisy", "the workload uses no main-process test hooks"
- [ ] 6.5 Write `apps/desktop/scripts/lag-probe/workload-cli.test.mjs` and pass "a busy machine is refused" and "two smoke runs write one report with medians"

## 7. Docs and wrap-up

- [ ] 7.1 Add a "Measuring lag" section to `apps/desktop/README.md`: quit pi-gui, `open -a pi-gui --env PI_GUI_LAG_PROBE=1`, work normally, quit, `pnpm --dir apps/desktop run lag-report -- --latest --out lag-report.md`; and the workload command with `--force`, `--runs`, `--size`, `--label`
- [ ] 7.2 Run `pnpm check` and the full `tests/core/lag-probe.spec.ts`; review the diff for unneeded abstractions and confirm no section call remains on a path that runs when the probe is off beyond the boolean check
