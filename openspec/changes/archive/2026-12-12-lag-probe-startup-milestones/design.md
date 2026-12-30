## Context

The lag probe (`apps/desktop/electron/diagnostics/lag-probe*.ts`) starts in the `app.whenReady()` callback in `apps/desktop/electron/main.ts`. All records use one clock: epoch milliseconds from `performance.timeOrigin + performance.now()`, in main and in every renderer. The report is `apps/desktop/electron/diagnostics/lag-report.ts`. Renderer records reach main in batches, are validated by `decodeRendererBatch` in `lag-probe-format.ts`, and are stored by `storeRendererBatch` in `lag-probe-core.ts`.

## Goals / Non-Goals

**Goals:** know the time from process start to app ready and to a usable window; see the blocks during startup with names.

**Non-goals:** making startup faster; tagging main-process time outside startup (TASK-278); comparing two reports (TASK-248); a Startup section in the multi-run report.

## Spikes

### Which value reflects process launch in Electron main

Spike: `/tmp/lag-spike-255/` (outside the worktree). A Node launcher took `Date.now()` right before spawning Electron 37.10.3 (the repo's version), and the Electron main script printed each candidate as an offset from that moment. Three runs on macOS; the third run also busy-waited 1500 ms in module code before ready.

| Candidate                                    | Run 1  | Run 2  | Run 3 (1500 ms module work) |
| -------------------------------------------- | ------ | ------ | --------------------------- |
| `process.getCreationTime()` in main          | 1 ms   | 1 ms   | 1 ms                        |
| `app.getAppMetrics()` Browser `creationTime` | 1 ms   | 1 ms   | 1 ms                        |
| `performance.timeOrigin`                     | 77 ms  | 42 ms  | 42 ms                       |
| `Date.now() - process.uptime() * 1000`       | 262 ms | 120 ms | 125 ms                      |
| first line of `main.js` runs                 | 384 ms | 174 ms | 178 ms                      |
| app ready                                    | 460 ms | 228 ms | 1728 ms                     |

Result: `process.getCreationTime()` in main gives the OS process start time to about 1 ms. `performance.timeOrigin` and `process.uptime()` start later, when Node starts inside Electron, so they miss Electron's own start. Decision: `processStartAt = process.getCreationTime() ?? performance.timeOrigin` in main. The fallback exists only because the Electron type is `number | null`; on macOS and Linux Electron reads the OS value.

In a renderer, `process.getCreationTime()` returns the renderer process's own start (561 ms and 310 ms in the spike), not the app's. So the renderer sends only times, and main computes the offset.

### Do paint entries fire in a window that is never shown

Core tests run with `PI_APP_TEST_MODE=background`, where `createWindow` never calls `window.show()`. Same spike: a `BrowserWindow` with `show: false` and `backgroundThrottling: false`, a preload with `new PerformanceObserver(...).observe({ type: "paint", buffered: true })`.

Result on macOS: `first-paint` and `first-contentful-paint` both fired (710 ms, 480 ms, 1916 ms after spawn), after `ready-to-show` (679 ms, 400 ms, 1887 ms). `document.visibilityState` was `visible` the whole time. So `ready-to-show` is the "window shown" milestone, also in background test mode, and first contentful paint works there.

Open risk: the spike ran on macOS only. CI runs core tests on Linux under Xvfb. `ready-to-show` already depends on a first paint there, and the existing renderer `frame` test passes there, so paint entries are expected to fire. If the core milestone test fails on Linux CI only for `first-paint`, report it to the lead; do not drop the assertion.

## Decisions

### Record format

In `lag-probe-format.ts`:

```ts
export const LAG_MAIN_MILESTONES = [
  "app-ready",
  "store-ready",
  "window-created",
  "window-shown",
] as const;
export const LAG_RENDERER_MILESTONES = ["first-paint", "first-state", "first-transcript"] as const;
export type LagMainMilestone = (typeof LAG_MAIN_MILESTONES)[number];
export type LagRendererMilestone = (typeof LAG_RENDERER_MILESTONES)[number];
export type LagMilestoneName = LagMainMilestone | LagRendererMilestone;

export interface LagMilestoneRecord extends RecordBase {
  readonly type: "milestone";
  readonly name: LagMilestoneName;
  /** Always set in a recording; a renderer batch leaves it out and main fills it in. */
  readonly sinceProcessStart?: number;
}
```

- `LagStartRecord` gets `readonly processStartAt?: number`. Optional only so old recordings still type-check in the report; the probe always writes it.
- `LagRecord` gets `LagMilestoneRecord`.
- `LAG_PROBE_FORMAT_VERSION` stays 1. The change only adds a field and a record type; the report handles their absence.
- `decodeRendererBatch` accepts `type: "milestone"` when `at` is a finite number and `name` is one of `LAG_RENDERER_MILESTONES`. Any other name (a main milestone or an unknown one) makes the whole batch malformed, as with other bad records.

### Probe core

In `lag-probe-core.ts`:

- `LagStartInfo` adds `"processStartAt"` to its picked fields. `start()` already spreads `startInfo` into the start record.
- New method `LagProbe.milestone(name: LagMilestoneName, at: number = this.options.clock.now(), windowId?: number): void`. It returns at once when the probe is disabled, not started, or has no `startInfo` (renderer probes). It keeps a private `Set` of recorded names and ignores a name already in it. Otherwise it pushes `{ type: "milestone", at, name, sinceProcessStart: round(at - startInfo.processStartAt), ...(windowId === undefined ? {} : { windowId }) }`.
- New method `LagProbe.beginSpan(tag: string): () => void`. When disabled it returns one shared no-op function. Otherwise it reads `clock.now()` and returns a function that calls `this.recordSpan(tag, start, clock.now())`. `recordSpan` already subtracts the sections that ran inside the span, so nested sections such as `catalog:*` or `state.emit` keep their own time. The returned function must be called before the next `await`; a span never crosses a tick.
- `storeRendererBatch`: a `milestone` record calls `probe.milestone(record.name, record.at, windowId)` instead of `probe.add(...)`. Other records are unchanged.

### Main process

In `lag-probe-active.ts`, two helpers with no work when the probe is off:

```ts
const NOOP = () => undefined;
export function milestone(name: LagMainMilestone): void {
  active?.milestone(name);
}
export function beginSection(tag: string): () => void {
  return active ? active.beginSpan(tag) : NOOP;
}
```

In `lag-probe.ts`:

- `startLagProbe()` passes `processStartAt: process.getCreationTime() ?? performance.timeOrigin` in `startInfo`.
- New export, next to `testIntervalMs()`:

```ts
export function isAppTestMode(env: NodeJS.ProcessEnv): boolean {
  return env.PI_APP_TEST_MODE === "foreground" || env.PI_APP_TEST_MODE === "background";
}

export function startupBlockMs(env: NodeJS.ProcessEnv): number {
  if (!isAppTestMode(env)) return 0;
  const ms = Number(env.PI_APP_TEST_STARTUP_BLOCK_MS);
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

/** Test mode only: busy-waits PI_APP_TEST_STARTUP_BLOCK_MS so a core test gets a startup block. */
export function blockStartupForTest(): void {
  const ms = startupBlockMs(process.env);
  if (ms === 0) return;
  const end = performance.now() + ms;
  while (performance.now() < end) {
    // Hold main inside the startup section.
  }
}
```

In `main.ts`, inside the `app.whenReady().then(async () => { ... })` callback, in this order:

1. Right after `startLagProbe();`: `milestone("app-ready");`.
2. Right after the `if (pupSkillsStatus.state !== "ok") { ... }` block, hoist the frame bridge read out of the `DesktopExtensionViewOwner` options, so no `await` sits inside the next span: `const frameBridgeBody = await readFile(createRequire(__filename).resolve("@pi-gui/extension-ui/frame-bridge"), "utf8");` and use `body: frameBridgeBody` in `hostAssets`.
3. Next line: `const endServices = beginSection("startup.services");`. It covers `bundledMcpServers(...)` through `const hostHandlers = createMainHostHandlers(...)`.
4. Right before `store = new DesktopAppStore({`: `endServices();`, then `const endStore = beginSection("startup.store");`, then `blockStartupForTest();`.
5. Right after `store.setViewedThreads(() => windowOwner.visibleSelectedThreads());`: `endStore();`.
6. Right after `await store.initialize();`: `milestone("store-ready");` then `const endOwners = beginSection("startup.owners");`.
7. Right before `integratedTerminalShell = (await store.getState()).integratedTerminalShell;`: `endOwners();`.
8. Right after that line: `const endIpc = beginSection("startup.ipc");`. It covers `nativeTheme.on(...)` through `registerDesktopIpc({ ... });`.
9. The `createAppWindow();` call that follows `registerDesktopIpc` becomes `endIpc();` then `section("startup.window", () => createAppWindow());`. The `createAppWindow()` call in the `activate` handler stays as it is.

In `createWindow()`:

- Right after the `const window = new BrowserWindow({ ... });` statement: `milestone("window-created");`.
- First line of the existing `window.once("ready-to-show", () => { ... })` handler: `milestone("window-shown");`.

Later windows call the same code; the probe ignores the repeated names. Modal windows do not use `createWindow()`.

Why spans and not `section(() => ...)`: the startup callback declares many `const` values that later code uses, and it has `await`s between steps. Begin and end lines keep the code as it is.

### Renderer

In `lag-probe-renderer-core.ts`, `RendererLagProbe` gets `milestone(name: LagRendererMilestone, at: number): void`. It keeps a private `Set` of names sent by this page and ignores repeats. Otherwise, inside `probe.measure(...)`, it calls `probe.add({ type: "milestone", at, name })`.

In `lag-probe-preload.ts`, `installPreloadLagProbe(ipcRenderer, argv, channels)`. The third parameter changes from `batchChannel: string` to:

```ts
export interface LagProbePreloadChannels {
  readonly batch: string;
  readonly stateRequest: string;
  readonly stateChanged: string;
  readonly selectedTranscriptRequest: string;
  readonly selectedTranscriptChanged: string;
}
```

`preload.ts` passes `{ batch: desktopIpc.lagProbeBatch, stateRequest: desktopIpc.stateRequest, stateChanged: desktopIpc.stateChanged, selectedTranscriptRequest: desktopIpc.selectedTranscriptRequest, selectedTranscriptChanged: desktopIpc.selectedTranscriptChanged }`. `IpcRendererLike` adds `on(channel, listener)` and `invoke(channel, ...args): Promise<unknown>`. With `mark = (name) => renderer.milestone(name, clock.now())`, after the probe starts:

- `observe("paint", (entry) => { if (entry.name === "first-contentful-paint") renderer.milestone("first-paint", performance.timeOrigin + entry.startTime); }, { buffered: true })`. The paint entry type is `{ name: string; startTime: number }`.
- `ipcRenderer.on(channels.stateChanged, () => mark("first-state"))`.
- `ipcRenderer.on(channels.selectedTranscriptChanged, (_event, payload) => { if (payload) mark("first-transcript"); })`.
- Replace `ipcRenderer.invoke` with a wrapper that calls the original. For `channels.stateRequest` it attaches `.then(() => mark("first-state"), () => undefined)` to the answer. For `channels.selectedTranscriptRequest` it attaches `.then((record) => { if (record) mark("first-transcript"); }, () => undefined)`. It returns the original promise unchanged.

The first of the pulled answer and the pushed message wins. With the probe off, `installPreloadLagProbe` returns before any of this.

### Report

In `lag-report.ts`, `singleReport` inserts a startup section after the `## Recording` block and before `## Machine load`, only when `start.processStartAt` is a number. `multiReport` is unchanged.

- Milestone rows, in this order, labelled: `app-ready` App ready, `store-ready` Store ready, `window-created` Window created, `window-shown` Window shown, `first-paint` First renderer paint, `first-state` First state in renderer, `first-transcript` First transcript in renderer. The value is `formatNumber(sinceProcessStart)` of the first record with that name, or `-`.
- Blocks before the window was shown: main and renderer `block` records with `at - delay < window-shown.at`, sorted by `at - delay`. Columns: Process, Start ms (`formatNumber(at - delay - processStartAt)`), Delay ms (`formatNumber(delay)`), Sections (the record's first 3 sections as `<tag> <formatNumber(self)>`, then `(untagged) <formatNumber(untagged)>` when untagged is above 0, joined with `, `).
- With no `window-shown` milestone the subsection body is `No window-shown milestone recorded.` With no matching block it is `No blocks before the window was shown.`

Expected Startup section for the fixture `startup.jsonl` (the unit test compares this exact text, which sits between `## Startup` and the next `## ` heading):

```
## Startup

| Milestone | ms from process start |
| --- | --- |
| App ready | 3500 |
| Store ready | 4200 |
| Window created | 4300 |
| Window shown | 4800 |
| First renderer paint | 4900 |
| First state in renderer | 5000 |
| First transcript in renderer | - |

### Blocks before the window was shown

| Process | Start ms | Delay ms | Sections |
| --- | --- | --- | --- |
| main | 4100 | 300 | startup.store 250, (untagged) 50 |
| renderer | 4630 | 220 | render:app 200, (untagged) 20 |
```

The renderer block ends at P + 4850, after `window-shown` at P + 4800. So a report that filters by block end (`at`) instead of block start (`at - delay`) leaves it out and fails the test.

The fixture uses `P = 1700000000000`. It has a full start record (copy the field set of `session.jsonl`'s start record, with `at` P + 3500 and `processStartAt` P), the six milestone records (`first-paint` and `first-state` with `windowId` 1), the three block records (the renderer one at P + 4850 with delay 220, sections `render:app` 200, untagged 20, `windowId` 1, `busy: false`, `focused: true`), one main summary and an `end` record. `session.jsonl` and `session.expected.md` stay unchanged.

### Tests

- The core milestone test uses the existing `withProbe` scene. It reads `process.getCreationTime()` with `harness.electronApp.evaluate`, calls `selectSeeded(window)`, then polls `records()` until all seven milestone names are present, then asserts.
- The core startup block test uses `withScene({ ...ONE_SUMMARY_ENV, PI_APP_TEST_STARTUP_BLOCK_MS: "300" }, ...)`, waits for `sidebar-toggle`, lets the scene quit the app, then reads the recording with `readRecordings(userDataDir)` as `summariesAfterQuit` does.

## Risks / Trade-offs

- Paint entries on Linux CI are not spiked (see above).
- `catalogs.json` and `ui-state.json` are parsed after an `await` inside `JsonCatalogStore` (a package) and `UiStatePersistence.load`. That time stays untagged. Tagging it needs changes at each call site; TASK-278 covers untagged main time.
- Time between process start and app ready stays one gap. Its parts (Electron start, bundle load, module code) need a probe that starts before the main bundle loads. Not asked for.
- `structuredClone` in `store.getState()` runs between `startup.owners` and `startup.ipc` and stays untagged.
