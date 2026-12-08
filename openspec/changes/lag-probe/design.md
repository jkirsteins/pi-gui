# Design

## Context

Lag the user feels comes from a busy main thread in Electron main (input routing, IPC, state pushes) or in a renderer (input, React, layout, paint). On `jk`, main also runs pi and every pi extension (TASK-147 moves them out). The app has two perf diagnostics (`tests/perf/streaming-profile.spec.ts`, `tests/perf/parallel-children-profile.spec.ts`) that measure one synthetic scenario each with ad hoc patches; nothing records lag during real use, and nothing says what ran during a block.

The user chose three data sources: an in-app probe for real sessions, a scripted repeatable workload, and the user's own session report (run by the user, not a check). The machine is often heavily loaded by other programs (load average 40 to 55 on 10 cores, 80% CPU used by others, measured during this design), so every number must come with the machine load it was taken under.

## Goals / Non-goals

Goals: name the work that blocks main and the renderer, with how often and how long; separate pi-gui's own blocks from a busy machine; stay cheap enough for a whole working session; give the same scripted input before and after TASK-147.

Non-goals: fixing lag; measuring pi runtime processes added by TASK-147; a settings toggle; a before/after comparison command; checks that depend on machine speed.

## Decisions

### 1. Block detection: a drift timer in both processes

Each probed thread runs a 50 ms `setInterval`. A tick that fires 50 ms or more after it was due is a block; the delay is how late it fired. The threshold matches the browser's long-task definition.

Why not only browser APIs: spike 3 showed that a 300 ms busy wait inside an Electron IPC listener in the renderer produced no `longtask` and no `long-animation-frame` entry, in the preload world or the main world, while a drift timer saw a 253 ms delay. Electron delivers IPC outside the web task model. pi-gui's state and transcript pushes are IPC, so long-task APIs alone would miss the main suspect. They are still used for what they add (decision 4).

In main, Node's `monitorEventLoopDelay` histogram adds p50/p99/max per summary (spike 1: works in Electron 37). It cannot say when a block happened, so it does not replace the timer.

False blocks: a hidden renderer page has its timers throttled by Chromium, so the renderer ignores ticks while `document.visibilityState` is hidden and the first tick after it becomes visible. A system sleep stretches one tick; main drops the tick that spans `powerMonitor` `suspend`/`resume` and the renderer drops ticks over 10 s as well (no sleep event there). macOS App Nap may throttle a hidden app: blocks carry whether an app window was focused so real-session reports can separate background time, and the workload starts the `prevent-app-suspension` power save blocker.

### 2. Attribution: named sections, self time, clipped to the tick window

`section(tag, fn)` times the synchronous run of `fn` with `performance.now()`. A stack gives self time (nested sections subtracted). Per process the probe keeps the sections since the previous tick (tag, start, self time); on a block it writes them clipped to `[previous tick, this tick]`, largest first, at most 30, plus `untagged = max(0, delay - tagged self total)`. On a normal tick it drops them. Per-tag totals for the 30 s summary are kept in a map keyed by tag.

Async work: a section only covers synchronous time. A handler that awaits is timed up to its first await; work after the await counts toward the section that covers it then, or toward `(untagged)`. The tags are therefore put on the synchronous functions where the heavy work is (state projection, cloning, serialization, transcript build and patch), not only on entry points. `AsyncLocalStorage` could carry the entry point across awaits, but in Node 22 (Electron 37) it turns on promise hooks for the whole process, which breaks the overhead budget; rejected.

Main sections (spec table) were picked from the code:

- every IPC handler: `ipcMain.handle` and `ipcMain.on` are wrapped once at startup, before `registerDesktopIpc`, so all 150+ channels and `mainFrameHandler` channels are covered without touching call sites. The wrapper lives in its own module, added to the raw-`ipcMain` allowlist in `scripts/ipc-main-frame-boundary.test.mjs` with the reason "times handlers when the lag probe is on; registers no channel".
- state snapshot: `DesktopAppStore.emit` (`state.emit`), `projectStateForView` (`state.project`), the synchronous steps of `refreshState` (`state.refresh`), and every send of `pi-gui:state-changed` in `WindowOwner` (`publishState`, `runImmediateStateAction`) as `state.push` (projection for the window, `stateForPush`, structured-clone serialization in `webContents.send`).
- transcript: `buildSelectedTranscriptRecord` (`transcript.build`) and the patch and send in `WindowOwner.publishTranscript` (`transcript.push`).
- event relay: the synchronous apply steps of `handleSessionEvent` per event type (`session-event:<type>`), which on `jk` also cover streaming deltas from every running thread.
- persistence: `persistUiState` serialization (`ui-state.write`); the `JsonCatalogStore` instance's method groups (`workspaces`, `worktrees`, `sessions`) wrapped with a method proxy (`catalog:<group>.<method>`) before the store is handed to the driver and the worktree manager, so their catalog calls are timed too.
- pi driver: the `PiSdkDriver` instance wrapped with the same proxy (`driver:<method>`). On `jk` this covers pi session creation and extension loading that runs synchronously inside driver calls. Extension code that pi runs later from its own events stays `(untagged)`; a large untagged share during streaming on `jk` that disappears after TASK-147 is itself evidence.
- git capture: synchronous steps of `TurnCheckpointStore.capture` and `recordBoundary` (`git.capture`).
- orchestration hydrate and project (`orchestration.project`), workspace sync (`workspace.sync`), and the probe's own flush (`probe.flush`) so its cost shows.

Renderer sections: every listener preload registers with `ipcRenderer.on` runs inside `ipc:<channel>` (spike 2: wrapping in the preload world covers a main-world callback handed to `piApp.onStateChanged`). React work is measured by a `useRenderSection(tag)` hook in `App`, `Sidebar`, `ConversationTimeline` and the composer panel: it notes `performance.now()` in the component body and reports `(tag, start, end)` from `useLayoutEffect`. React's `<Profiler>` is not used because its callback is disabled in production builds. Layout effects run children first, so the preload subtracts already-reported nested spans for self time. The hook reads `window.piApp.lagProbe` and does nothing when it is absent.

### 3. The renderer probe lives in the preload

The preload runs in an isolated world in the same renderer thread. It owns the drift timer, the observers, the section stack and batching, and exposes only `piApp.lagProbe = { enabled: true, renderSection(tag, start, end) }`. Spike 2: `PerformanceObserver` works in the preload world, its `performance.now()` shares the page's time origin, and a contextBridge call costs about 0.6 us. Batches go to main every 5 s over one `ipcRenderer.send` channel registered (only when the probe is on) through `register-desktop-ipc.ts` with a decoder that rejects malformed batches. The preload learns the probe is on from an `additionalArguments` flag (`--pi-gui-lag-probe`), as it already does for window chrome (spike 1: works with `sandbox: true`).

### 4. What the browser APIs add

- `long-animation-frame` (Chromium 138 supports it, spike 1): for frames of 50 ms or more, script time versus style and layout time. Script attribution (`scripts[]`) is empty for `file://` pages (spike 1b: filled over `http://`, empty over `file://`); the packaged and test app loads its renderer from `file://`, so it is not recorded.
- Event Timing (`event` entries, spike 4): a key press during a 300 ms IPC block showed 245 ms input delay and 456 ms duration, with the target element. This is the closest measure of lag the user feels; recorded for interactions of 100 ms or more with the target's `data-testid`.
- `longtask` is not recorded: it adds nothing over long animation frames.

### 5. Machine load

Main samples every 5 s: `os.loadavg()[0]`, per-core times from `os.cpus()` (whole-machine CPU over the interval), and `app.getAppMetrics()` summed `percentCPUUsage` divided by cores (pi-gui's share). Other programs = machine minus pi-gui. Busy = other programs above 50% of the machine. Load average is recorded for information but not used in the rule, because it counts pi-gui's own threads during a run. The same rule gates the workload before it starts (pi-gui is not running then, so other programs = machine). Spike 5: on this machine at load 22 to 54 the whole-machine CPU use was 80%, so the rule refuses, as the user expects; a 3 s sample costs nothing measurable.

### 6. Recording format

JSONL, one file per app run in `<userData>/lag-probe/<YYYY-MM-DDTHH-MM-SS>-<pid>.jsonl` (`userData` is `~/Library/Application Support/pi` on macOS, or `PI_APP_USER_DATA_DIR`). Every record has `type` and `at` (epoch ms from `performance.timeOrigin + performance.now()`, so main and renderer records share one clock). Types: `start`, `block`, `frame`, `interaction`, `summary`, `load`, `suspend`, `resume`, `end`. Records are buffered and appended every 5 s with `fs.promises.appendFile`, and synchronously once at quit (`will-quit`) so the `end` record lands. At start the probe deletes the oldest files matching its own name pattern beyond 20 (including the new one); it touches no other file. The format and the busy rule live in one module without Electron imports, shared by main, preload and the report.

### 7. Overhead budget and how it is checked

Budget: at most 1% of main-thread time in main and in each renderer, and at most 2 MB per hour of recording without blocks, plus at most 1 KB per block record.

- Measured costs (spike 1, Electron 37 main): a `performance.now()` pair around a call is about 46 ns; `os.loadavg` 1 us; `os.cpus` 12 us; `app.getAppMetrics` 85 us. At 20 ticks per second, a 5 s load sample and a 5 s flush, the timers cost well under 0.1%. Sections dominate only on very hot paths (streaming deltas): 10,000 section calls per second at about 100 ns is 0.1%.
- Checked structurally, without timing, by the unit scenario "the probe's work is bounded in a simulated hour": a fake clock and sink count timer firings, writes and bytes for a simulated hour of heavy section use.
- Checked in every real recording: the probe times its own callbacks and counts section calls; at start it times 10,000 empty sections for the per-call cost. The report prints `Probe overhead: main X%, renderer Y% (budget 1%)` and adds `- OVER BUDGET` when exceeded. Timing thresholds are not asserted in tests because the machine is busy.

When the probe is off the cost is one boolean check per section call and nothing else (no timers, observers, files or preload API).

### 8. Report

A pure summarizer (`apps/desktop/electron/diagnostics/lag-report.ts`, no Electron imports, typechecked with the main tsconfig, not bundled since main does not import it) and a thin CLI (`apps/desktop/scripts/lag-probe/report-cli.ts`, run with `jiti`, as `capture-showcase.mts` already is). Per-source numbers come from blocks: each block's delay is split across its sections in proportion to their self time, the rest to `(untagged)`; count = blocks the source took part in; total, p50, p95, max over its attributed delay. Blocks are split into machine calm and machine busy so a report shows how much lag came while others used the CPU. Expected output is a checked-in markdown fixture, so formatting changes are deliberate.

### 9. Scripted workload

A Playwright perf spec (`tests/perf/lag-workload.spec.ts`) does one run, reusing `launchDesktop`, `makeGitWorkspace`, the scripted OpenAI server and the stop-work rig's lifecycle-worktree setup. Two helper extensions: the scripted server gains a paced streaming reply (`{ stream: string[], intervalMs }`), and a seeding helper writes a pi session file with many message pairs (`seedLongSessionFixture`), since the existing fixture writes one pair and `seedTranscriptMessages` uses a main-process test hook. A CLI (`scripts/lag-probe/workload.ts`, run with `jiti`) does the load gate, runs the spec once per run with environment for size, output folder and user data folder, collects recordings and calls the summarizer. Its logic (`runWorkload({ sampleLoad, runOnce, ... })`) takes the sampler and the single-run function as parameters so the unit tests use fakes. `PI_GUI_LAG_WORKLOAD_LOAD_SAMPLE` overrides the sampler for the CLI refusal test; it is a dev-script seam, not app code.

The workload talks to the app only through the window, files and the scripted model, so it does not depend on main's internals, which TASK-147 changes. The one exception is starting the power save blocker (decision 1). A unit scenario reads the spec for forbidden hooks to keep it that way.

Sizes:

| Phase                    | Full                                                                                                                                                   | Smoke                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------ |
| `startup`                | launch until the window shows the seeded project                                                                                                       | same                     |
| `open-long-threads`      | select 8 seeded threads of 300 messages each, waiting for each timeline to lay out                                                                     | 3 threads of 40 messages |
| `parallel-streaming`     | start 4 threads from the composer; each answer streams 600 chunks 15 ms apart; one thread also runs a `bash` tool that writes files in the git project | 2 threads, 100 chunks    |
| `switch-while-streaming` | while those streams run, switch threads 20 times and scroll the timeline with the mouse wheel                                                          | 4 switches               |
| `lifecycle-task`         | in a lifecycle task worktree at stage `build`, a thread gets a prompt; the model edits a file with a tool and calls a lifecycle tool, over 3 turns     | 1 turn                   |
| `typing`                 | type 200 characters into the composer of a streaming thread                                                                                            | 20 characters            |

Size full takes a few minutes per run; three runs about 10 minutes. Size smoke is for checks.

### 10. Test lanes

- Unit (`tests/unit/lag-probe.spec.ts`, `lag-report.spec.ts`, `lag-workload.spec.ts`): probe core with fake clock, timers, sink, CPU readings and document; report with fixtures; workload runner with fakes. No Electron.
- Core (`tests/core/lag-probe.spec.ts`): the real app with the probe on. So core tests need not wait 30 s for a summary, `PI_APP_TEST_LAG_PROBE_INTERVAL_MS` replaces the flush, load and summary intervals, and only when `PI_APP_TEST_MODE` is set (the existing test-mode switch); the tick stays 50 ms. Blocks are made by the test itself (busy-wait inside a patched `webContents.send`, in a listener the test registers through `piApp.onStateChanged`, in a composer keydown listener, in a renderer timer, or directly through the test runner in main). Assertions are lower bounds on durations the test controls (a busy-wait of 300 ms always yields a section of at least 300 ms), never upper bounds, so a loaded machine cannot make them fail. Runs in CI with the core lane.
- Perf (`tests/perf/lag-workload.spec.ts`): smoke run as a check; not in CI.
- Node test (`scripts/lag-probe/workload-cli.test.mjs`): runs the real CLI; not in CI (it launches the app twice).
- Production (`tests/production/packaged-lag-probe.spec.ts`, script `test:prod:packaged-lag-probe`): packages the app and starts it with `open -n -a ... --env`, macOS only.

## Spikes

All in `/tmp/lagspike`, outside the worktree, with the cached Electron 37.10.3 (Node 22.21.1, Chromium 138.0.7204.251), on macOS 27.0.1 at load average 40 to 55 on 10 cores.

1. Main block detection and costs. A 50 ms drift timer saw a 300 ms busy-wait inside a tagged section as a 445 ms block attributed to that section, and a 200 ms untagged busy-wait as a 192 ms untagged block. `monitorEventLoopDelay` reported p99 and max 462 ms. Costs: `performance.now()` pair 46 ns, `os.loadavg` 1 us, `os.cpus` 12 us, `app.getAppMetrics` 85 us. `additionalArguments` reaches a sandboxed, context-isolated preload's `process.argv`. Result: approach works.
   1b. `long-animation-frame` and `longtask` are supported. `scripts[]` attribution was empty for a `file://` page and filled (`invoker: TimerHandler:setTimeout`, function name, URL) over `http://`. The app loads its renderer from `file://` in production and tests (`appRendererUrl` in `main.ts`). Result: no script attribution; tags are required.
2. Preload-world probe. A section in the preload around a main-world callback passed through contextBridge measured a 300 ms block; the preload-world `PerformanceObserver` saw a 150 ms long frame; `performance.timeOrigin` is equal in both worlds; a contextBridge call costs about 0.6 us. Result: the renderer probe can live in the preload.
3. IPC blocks in the renderer. A 300 ms busy-wait in an IPC listener produced no `longtask` and no `long-animation-frame` entry in either world; a main-world 50 ms drift timer recorded a 253 ms delay. Result: drift timer required in the renderer.
4. Event Timing. A key press sent while an IPC listener blocked for 300 ms gave `keydown` entries with 245 ms input delay and 456 ms duration and the input's `data-testid`. Result: slow interactions can be recorded with their target.
5. `open --env` to a packaged app. A copy of Electron.app with the spike app in `Contents/Resources/app`, started with `open -n -a Spike.app --env PI_GUI_LAG_PROBE=1 --env ...`, wrote `{"probe":"1"}` from its main process. Result: works. If pi-gui is already running, `open` only activates it and the single-instance lock drops a second process, so the user must quit pi-gui first (documented in the README).
6. App Nap. Two hidden-window Electron apps idled 30 s, one with `prevent-app-suspension`: 553 and 556 ticks of an expected 600, one 111 ms late tick without the blocker and none with it. Result: no clear App Nap throttling in 30 s at load 54, and an idle process sees almost no false blocks even on this busy machine; the workload still starts the blocker because runs last minutes.
7. Machine load rule. `os.cpus()` deltas over 3 s gave 80% machine CPU use at a 1-minute load average of 22, with pi-gui not part of the measurement. Result: "other programs above 50% of the machine" classifies the current machine as busy.

## Risks / Trade-offs

- Sections cover only synchronous time; the untagged share may be large on `jk` because pi extension code runs from pi's own events. Mitigation: the report shows `(untagged)` explicitly; tags can be added later without format changes.
- Wrapping `ipcMain.handle` by replacing the method at startup is a monkeypatch. It is limited to the probe-on path and installed before any handler registers; the slow-main test control keeps working because it wraps entries in Electron's handler table, which then hold the probe's wrapper.
- PR #49 (TASK-147) edits `app-store.ts` heavily; merging `jk` into it will conflict around tagged lines. Section calls are one-line wraps, kept few to limit that.
- Medians of 3 runs on a noisy machine can still mislead; the report marks noisy runs instead of hiding them.

## Open questions

None blocking. Possible follow-ups for the backlog after the first reports: a before/after comparison command; probing the pi runtime processes after TASK-147.
