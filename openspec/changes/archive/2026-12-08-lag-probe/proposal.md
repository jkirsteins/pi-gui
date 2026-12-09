# Proposal

## Why

The user's base requirement is that the UI is always responsive. The responsiveness tasks (TASK-147 moves pi and its extensions out of Electron main, TASK-204 makes renderer actions asynchronous, TASK-187 pauses threads under machine load) are ordered by reasoning, not by data. One process sample of the packaged app hints that the renderer may be the bigger source of lag, but proves nothing. We need to measure where the lag comes from during normal use, now on `jk` (before TASK-147) and again after TASK-147 lands, with the same input, on a machine that is often heavily loaded by other programs (load average 40 to 55 on 10 cores during this design).

## What Changes

- **In-app lag probe, off by default.** Setting `PI_GUI_LAG_PROBE=1` in the app's environment turns it on for that app run, also for the packaged app (`open -a pi-gui --env PI_GUI_LAG_PROBE=1`). No rebuild and no settings toggle.
  - Electron main: a 50 ms drift timer finds event-loop blocks of 50 ms or more, and named sections (every IPC handler, state snapshot projection and push, transcript build and push, session-event handling, UI-state writes, catalog calls, pi driver calls, git turn capture, orchestration, workspace sync) tell what ran during each block. Main also records Node's event-loop delay histogram.
  - Renderer: the same drift timer (Electron IPC handling is invisible to the browser's long-task APIs, see design.md), named sections for every pushed IPC listener and for the main React surfaces (app, sidebar, timeline, composer), slow frames split into script and style/layout time, and slow key presses and clicks (input delay and processing time, with the target element).
  - Machine load every 5 seconds: load average, whole-machine CPU use, pi-gui's own CPU use and the CPU used by other programs. Every block carries whether the machine was busy, so a report can separate "pi-gui blocked itself" from "the whole machine was busy".
  - One JSONL recording per app run in `<user data>/lag-probe/`, newest 20 kept.
  - Overhead budget: at most 1% of main-thread time in each process and at most 2 MB of recording per hour without blocks. The probe measures its own cost and every report states it.
- **Report command.** `pnpm --dir apps/desktop run lag-report` turns one or more recordings (or the newest one with `--latest`) into a markdown summary: largest sources of lag in main and in the renderer with count, total, p50, p95 and max, slow frames, slow interactions, machine load, blocks while the machine was busy versus calm, the probe's overhead, per-phase numbers for scripted runs, and medians when given several runs.
- **Scripted workload.** `pnpm --dir apps/desktop run perf:lag-workload` builds the app, refuses to start on a busy machine unless `--force` is given (then the report is marked noisy), runs a repeatable normal-use workload 3 times by default with the probe on, and writes one report with medians. The workload uses a local scripted OpenAI-compatible model (no provider, no cost): long seeded threads, parallel streaming threads, thread switching while streaming, scrolling and typing, and a lifecycle task with tool calls in a git worktree. It drives the app only through its window, files on disk and the scripted model, so the same workload runs unchanged after TASK-147.

Out of scope: fixing any lag; the re-measure after TASK-147; filing backlog tasks from findings (the lead does that after the reports); a settings toggle for the probe; measuring the pi runtime processes that TASK-147 adds (the probe covers Electron main and renderers); a before/after comparison command (two reports are compared by reading them).

## Capabilities

### New Capabilities

- `lag-probe`: the in-app recording of main and renderer blocks with what ran, machine load, recording files, the overhead budget, and the report command.
- `lag-workload`: the scripted, repeatable normal-use workload with its machine-load gate, repeated runs and medians.

### Modified Capabilities

None.

## Impact

- New main-process module `apps/desktop/electron/diagnostics/` (probe core without Electron imports, Electron wiring, recording format, report summarizer). Section calls in `app-store.ts`, `window-owner.ts`, `main.ts` and the checkpoint store. `ipcMain.handle`/`ipcMain.on` are wrapped once at startup when the probe is on, so the IPC guard's raw-`ipcMain` allowlist gains the wrapper module.
- Preload: when the probe is on, wraps `ipcRenderer.on` listeners, runs the renderer probe and sends batches to main on one new fire-and-forget channel; exposes `piApp.lagProbe` (absent when off). Renderer: a `useRenderSection` hook in four components.
- New scripts `lag-report` and `perf:lag-workload`, a production lane script `test:prod:packaged-lag-probe`; the scripted model helper gains paced streaming replies; a long-session seeding helper.
- Overlaps with PR #49 (TASK-147), which edits `app-store.ts`. PR #49 merges `jk` into itself and so gets the probe; tags around driver calls then measure main's side of the process boundary.
