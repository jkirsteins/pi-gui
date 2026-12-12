## Why

The lag probe starts inside `app.whenReady()`. Everything before that is invisible: Electron start, loading the main bundle and module-level code. In a real session the probe's start record came about 3.5 s after the process started, and nothing recorded that gap. No record says when startup finished, so the report cannot say how long it took until the window was usable. Later tasks need these numbers to attack the largest startup steps.

## What Changes

- The `start` record gets `processStartAt`: the time the OS started the main process (`process.getCreationTime()`).
- A new `milestone` record type. Each milestone is written once per app run, with its time and its offset from process start. Main writes `app-ready`, `store-ready`, `window-created` and `window-shown`. The renderer sends `first-paint`, `first-state` and `first-transcript`.
- The synchronous startup steps in `main.ts` between app ready and the first window run in named sections: `startup.services`, `startup.store`, `startup.owners`, `startup.ipc` and `startup.window`.
- A test-mode hook, `PI_APP_TEST_STARTUP_BLOCK_MS`, busy-waits inside `startup.store`, so a core test can prove that a startup block is attributed to a startup section.
- The single-recording report gets a `## Startup` section: each milestone's offset from process start, and the blocks that started before the window was shown.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lag-probe`: the recording covers startup from process start, and the report has a Startup section.

## Impact

- `apps/desktop/electron/diagnostics/lag-probe-format.ts`, `lag-probe-core.ts`, `lag-probe-active.ts`, `lag-probe.ts`, `lag-probe-preload.ts`, `lag-probe-renderer-core.ts`, `lag-report.ts`
- `apps/desktop/electron/main.ts` (milestones, startup sections, test hook)
- Tests: `apps/desktop/tests/unit/lag-probe.spec.ts`, `apps/desktop/tests/unit/lag-report.spec.ts`, `apps/desktop/tests/core/lag-probe.spec.ts`, new fixture `apps/desktop/tests/fixtures/lag-probe/startup.jsonl`
- No new dependency. With the probe off, the new calls do nothing.
