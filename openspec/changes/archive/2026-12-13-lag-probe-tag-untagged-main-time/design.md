## Context

The main probe (`apps/desktop/electron/diagnostics/lag-probe-core.ts`) finds blocks with a 50 ms timer. A block's untagged time is its delay minus the self time of the sections and spans in its tick window. TASK-278 asks for three things: runtime messages timed as `runtime.receive:<type>`, garbage collection pauses recorded and shown in the report, and untagged time under half of main stall time in the scripted workload. The user replaced the third with a recorded finding: see "What stays untagged".

## Spikes

All spikes ran on this machine (10 cores, Electron 37.10.3, Node 22.21.1) at jk commit 43dfbd85. Other agents kept the machine busy: load average 25 to 46 in every run. Spike code lived in a clone at `/tmp/t278-spike`, never in this worktree.

### S1. The full workload fails on jk

`pnpm --dir apps/desktop run perf:lag-workload --runs 1 --size full --force --out /tmp/t278-baseline` failed twice out of two at startup: "Expected: >= 8, Received: 5" at `lag-workload.spec.ts:193`. A screenshot taken 3 s later shows 5 rows and a "Show more" button. `showAllThreads` looks for the button once; when the button is not rendered yet, it stops. With a polling wait in the spike clone, all 20 full runs of the spikes passed, each in about 26 s. The fix belongs to TASK-281.3; this change does not touch `lag-workload.spec.ts`. One smoke-size run passed without the fix.

### S2. Baseline: what the untagged main time is

Full size, 13 runs, with the S1 spike fix and without the S5 hook. Main had only 1 to 4 blocks per run, 165 to 400 ms in total. The blocks were of three kinds:

| Block        | When                                                        | Delay         | Untagged                     | Main thread CPU in the window           |
| ------------ | ----------------------------------------------------------- | ------------- | ---------------------------- | --------------------------------------- |
| Startup      | window creation                                             | 50 to 100 ms  | about 0 (`startup.window`)   | about 50 ms                             |
| Thread start | first new thread of `parallel-streaming` (in 10 of 13 runs) | 50 to 82 ms   | all of it                    | 90 to 116 ms in a 100 to 131 ms window  |
| Teardown     | after the last phase, while the test closes the app         | 102 to 173 ms | all of it, no section at all | 150 to 181 ms in a 150 to 220 ms window |

Untagged share over all blocks: 0.62 to 1.00 per run. Over blocks inside the workload phases only: 0.00 to 1.00, and one run had no block inside the phases at all. The share of one run depends on whether the thread-start block happens, so it swings widely from run to run.

How the spike found out what the blocks are:

- Main thread CPU per tick window, from `process.threadCpuUsage()` (it exists in Electron 37 main). In every untagged block, main was on the CPU almost all the time. So the blocks are not the OS leaving main unscheduled, even with load average 25 to 46. An off-CPU bucket would explain almost nothing here.
- A V8 CPU profile of main (inspector `Profiler`, 0.5 ms sampling) for 5 runs:
  - Teardown block: 100% "(idle)" for V8 while the thread used about 150 ms CPU. This is native Chromium work, not JS. It starts about 35 ms after the test calls `rig.close()` and ends 30 to 100 ms before `before-quit` fires. Playwright's `ElectronApplication.close()` closes the browser context over CDP, so this is Electron's native teardown that starts before any app event. A test `electronApp.evaluate(() => 1)` made no block (3 tries).
  - Thread-start block: 20 to 60 ms of native work ("(idle)" with high thread CPU), then 40 to 95 ms of JS. That JS is thread-title generation: `generateThreadTitle` in `packages/pi-sdk-driver` runs `runSmallModelPrompt` in main. It creates a model runtime (model registry load, schema checks, auth storage locks with sync file calls), creates an agent session, and on the first title it imports and compiles provider ES modules. All of it runs in async continuations after `driver:generateThreadTitle` returns, so no section covers it. About 3 ms more is `structuredClone` in `publishTranscript`.
- macOS `sample` of main gave no usable names for the native part: Electron Framework is stripped.

### S3. Runtime message sections

Spike: a section around the utility process `message` listener (`runtime.receive:<kind>`, events as `runtime.receive:event:<type>`) and a section around the event delivery in `RuntimeRouter`. Totals per full run: about 25 ms over about 11 000 calls (`call` 7 to 12 ms, event delivery `assistantDelta` 7 to 11 ms, `sessionUpdated` 5 to 7 ms). None of it was more than 0.3 ms inside any block. The largest message was 66 KB (a `response`), so native deserialization before the listener runs is small; a section cannot cover it anyway.

### S4. Garbage collection

`new PerformanceObserver(cb).observe({ entryTypes: ["gc"] })` works in Electron 37 main. Entries have `detail.kind` (1 minor, 4 major, 8 incremental, 16 weak callbacks, as in `perf_hooks.constants`), `startTime` (based on `performance.timeOrigin`) and `duration`. Feeding them to `recordSpan` worked. Totals per full run: minor 10 to 20 ms, major 5 to 11 ms, incremental about 0.5 ms. No block held more than 0.3 ms of garbage collection.

### S5. Timing async continuations with hooks

The spike wrapped title generation in an async section: `AsyncLocalStorage` plus `async_hooks.createHook({ before, after })`, enabled only while a title was being generated. It tagged 100 to 170 ms as `thread-title`. In-phase untagged share fell to 0.07 to 0.28. But the thread-start block grew from 50 to 82 ms to 123 to 252 ms. A micro benchmark (300 000 awaits) shows why: 20 ms without hooks, 115 to 129 ms with `async_hooks` plus `AsyncLocalStorage`, about 300 ms with `v8.promiseHooks` and a `WeakSet` mark. Promise hooks make promise-heavy code about 5 times slower, so they would make the stall they measure. This design does not use them.

### S6. Probe overhead

The report's overhead line stayed at "main 0.0%" in every spike run. Runtime sections add about 11 000 section calls per run, about 3 ms at the measured 286 ns per call.

## Decisions

### Runtime message sections

- In `createRuntimeSpawner` (`apps/desktop/electron/runtime/spawn-runtime.ts`), `onMessage` registers `(message) => section(\`runtime.receive:${message.kind}\`, () => handler(message))`instead of`handler`. `section`comes from`../diagnostics/lag-probe-active`; it runs the handler directly when the probe is off. The kinds are the `RuntimeToMain`kinds:`ready`, `response`, `call`, `cancel`, `event`, `pong`.
- The listener section covers only the synchronous dispatch in `RuntimeClient.receive`. Event handling runs later, in the client's per-session queue. So `RuntimeRouter.startProcess` (`apps/desktop/electron/runtime/runtime-families.ts`) wraps its `onEvent` body: `onEvent: (event, subscription) => section(\`runtime.receive:event:${event.type}\`, async () => { ...the current body... })`. It covers delivery up to the first `await`that suspends. Event types are the fixed`SessionDriverEvent` union, so the tag count is bounded.
- `packages/pi-sdk-driver` does not change. The repository keeps it thin and free of probe code.

### Garbage collection

- `LagProbe` gets `gcPause(kind: string, start: number, end: number): void`. It calls `recordSpan(\`gc:${kind}\`, start, end)`and adds the pause to the interval's counters: count, total of`end - start`, and max. It does nothing when the probe is disabled.
- `summarize()` adds `gc: { count, total, max }` (ms, rounded like other fields) to the summary when the probe has seen at least one pause since it started, and then resets the counters. A probe that never saw a pause (the renderer) writes no `gc` field. `LagSummaryRecord` gets `readonly gc?: { readonly count: number; readonly total: number; readonly max: number }`. The format version stays 1: the field is optional and old recordings stay valid. `decodeRendererBatch` does not change.
- Counters count each pause in full. The span can show less self time: a pause inside a section is reported after the section, so `recordSpan` treats it as covered and gives it 0 self time. Block attribution then stays as it is today, and the counters give the true garbage collection time.
- `startLagProbe()` (`lag-probe.ts`) creates `new PerformanceObserver((list) => probe.measure(() => { for each entry: probe.gcPause(kindName, performance.timeOrigin + entry.startTime, performance.timeOrigin + entry.startTime + entry.duration) }))` and observes `{ entryTypes: ["gc"] }`. `kindName` maps `perf_hooks.constants.NODE_PERFORMANCE_GC_MINOR` to `minor`, `NODE_PERFORMANCE_GC_MAJOR` to `major`, `NODE_PERFORMANCE_GC_INCREMENTAL` to `incremental`, `NODE_PERFORMANCE_GC_WEAKCB` to `weakcb`, and any other value to `other`. The `will-quit` listener calls `drainGcObserver(observer, probe)` (review fix round 1) before `probe.shutdown()`.
- Known limit: an observer callback runs after the pause. When the next tick runs first, the span falls outside that tick's window and the block does not show it. The summary counters still count it.
- Late spans and the tick (review fix round 1). A tick clears the entries list that `recordSpan` uses to find covering sections. So a pause inside a section, delivered after a tick, was counted again as `gc:<kind>` self time. The probe keeps the previous tick window's entries for `recordSpan` only. A spike measured at most 1 tick between a pause's end and its observer callback: 543 pauses in Electron 37 main and 206 in Electron as Node, with a 1 ms interval timer and work in timers, immediates and 120 ms long tasks.
- The `gc` field after the first pause (review fix round 1). A flag `gcSeen` turns on at the first pause and never turns off, so a later interval without a pause writes zeroes.
- Pauses at quit (review fix round 1). Node passes a gc entry to the observer in two steps: it queues the entry in the observer's buffer, then calls the callback from a later immediate. A spike in Electron 37 main (`--js-flags=--expose-gc`, 3 runs) showed `takeRecords()` is empty in the same turn as the pause, in a microtask and in `nextTick`, but returns the entry in an immediate that runs before the callback. `will-quit` is a Chromium task and can run in that gap. So the `will-quit` listener takes those entries first. A pause from the last turn, which Node has not queued yet, cannot be taken synchronously. The spec says it is not counted.

### Report

- `lag-report.ts` adds one line after the event-loop delay line in the main section.
- One recording: `Garbage collection in main: <count> pauses, <total> ms in total, longest <max> ms`. Count and total are sums over the main summaries, longest is the max. Numbers use `formatNumber`; "pauses" uses `plural`.
- Several runs: `Garbage collection in main (median of runs): <count> pauses, <total> ms in total, longest <max> ms`, the medians of each run's count, total and longest.
- When no main summary in any run has a `gc` field, the report has no such line. So existing fixtures and their expected reports do not change.

## What stays untagged

Decided by the user: criterion 3 of TASK-278 (untagged time under half of main stall time) is replaced by this finding. It has no scenario.

In the scripted lag workload on jk (13 full runs, S2), the untagged share of main stall time was 0.62 to 1.00 per run. The tags of this change (runtime messages and garbage collection) do not lower it: they hold at most 0.3 ms of any block (S3, S4). What stays untagged:

- **Harness teardown, 102 to 173 ms per run.** Main is on the CPU the whole time, but V8 is idle, so it is native Chromium work. It starts about 35 ms after the test calls `rig.close()`, when Playwright closes the browser context over CDP, and ends 30 to 100 ms before `before-quit` fires. No app event or JS section runs then, so no section can cover it. It is more than half of all main stall time in most runs. It is test harness work, not app lag in use.
- **Thread-title generation in main after an await, 40 to 95 ms.** At the first new thread, `generateThreadTitle` in `packages/pi-sdk-driver` runs `runSmallModelPrompt` in main: model runtime setup, auth storage with sync file calls, and on the first title an import and compile of provider ES modules. It runs in async continuations after `driver:generateThreadTitle` returns, so no section covers it.
- **Native thread-start work, 20 to 60 ms.** In the same block, before the title work, main is on the CPU with V8 idle. macOS `sample` gave no names, because Electron Framework is stripped.

Why not tag more:

- **Async hooks were rejected.** `AsyncLocalStorage` with `async_hooks` tagged 100 to 170 ms as thread-title work, but the thread-start block grew from 50 to 82 ms to 123 to 252 ms, 2 to 3 times longer. A micro benchmark of 300 000 awaits took 20 ms without hooks, 115 to 129 ms with `async_hooks` and `AsyncLocalStorage`, and about 300 ms with `v8.promiseHooks`. The probe would make the stall it measures (S5).
- **An off-CPU bucket would explain nothing.** Main thread CPU from `process.threadCpuUsage()` was close to the full tick window in every untagged block, even at load average 25 to 46. The OS did run main; main was busy (S2).

Follow-ups, already filed:

- TASK-281.34 "Move thread-title generation out of Electron main".
- A note on TASK-281.3 to stop counting stalls after the workload's last phase, so harness teardown does not count as app lag. TASK-281.3 also owns the sidebar wait fix of S1.

## Risks

- Runtime sections add about 11 000 section calls per full run. Overhead stays near 0.0% of the 1% budget (S6).
- The observer callback cost counts as probe cost through `probe.measure`.
