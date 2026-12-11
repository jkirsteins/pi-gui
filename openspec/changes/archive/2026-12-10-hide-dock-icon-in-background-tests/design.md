# Design

## Context

`apps/desktop/electron/main.ts` reads the test mode at module load:

```ts
const appTestMode = resolveAppTestMode(process.env.PI_APP_TEST_MODE);
const windowTestMode = appTestMode ?? "foreground";
```

Later, in `app.whenReady()`, dev builds on macOS call `app.dock?.setIcon(appIcon)`. Nothing hides the Dock icon today.

## Decisions

### 1. Hide the Dock icon at module load, right after `windowTestMode`

Add one statement directly after the `windowTestMode` line:

```ts
if (process.platform === "darwin" && appTestMode === "background") app.dock?.hide();
```

- It runs before `app.whenReady()`, so the icon never appears. The spike shows this works (see below).
- It checks `appTestMode`, not `windowTestMode`, because `windowTestMode` falls back to `"foreground"` and that is not the point here. Only an explicit `background` hides the icon.
- Keep the `setIcon` block as it is. The spike shows that `setIcon` after `hide()` does not bring the icon back.
- No helper function. The rule is one line.

### 1b. Record the Dock state at ready for the test

The test must prove the icon is hidden before ready, not only later. Add a test hook, using the existing `__PI_APP_TEST_HOOKS` object (it is only set up in test mode):

- Next to the line from Decision 1, declare `let dockVisibleAtReady: boolean | undefined;`.
- As the first statement after the `hasSingleInstanceLock` check in the `app.whenReady().then(...)` callback (before `startLagProbe()`), set `dockVisibleAtReady = app.dock?.isVisible();`.
- In the test hooks object, next to `signInUrlsOpened`, add `dockVisibleAtReady: () => dockVisibleAtReady,`.

### 2. Test in `apps/desktop/tests/core/app-lifecycle.spec.ts`

This file already launches pi-gui on macOS in every mode (`background`, `foreground`, unset, empty, invalid) through `launchLifecycleApp(testMode)`. It already skips on other platforms. The new tests go in a new `test.describe("macOS dock icon", ...)` block with the same `test.skip(process.platform !== "darwin", ...)` line.

- `hides the dock icon in background test mode`: launch with `"background"`. In one `harness.electronApp.evaluate`, read `globalThis.__PI_APP_TEST_HOOKS?.dockVisibleAtReady()` (typed as in `runtime-process.spec.ts` for `signInUrlsOpened`) and `app.dock?.isVisible()`. Expect `{ atReady: false, now: false }`, then `quitDesktop(harness)` in a `finally`.
- `keeps the dock icon when PI_APP_TEST_MODE is <label>`: one test per case `foreground`, `unset` (value `undefined`), and `invalid` (value `"unsupported"`). Expect `true`, then `quitDesktop(harness)` in a `finally`.

### 3. CI

- On pull requests the core shards run on `ubuntu-latest`. There the new tests skip, as the existing lifecycle tests do.
- On pushes the core shards run on `macos-latest`, so the tests run there.
- Locally on macOS the Verified-by commands run the tests for real.

## Spikes

All on this Mac, Electron 37.10.3 (the version in `apps/desktop/package.json`).

1. Plain Electron script in `/tmp/dockspike`:
   - `app.dock.hide()` before ready: `isVisible()` is false before ready, at ready, and after a hidden `BrowserWindow` loads a page. `executeJavaScript` in that hidden window still works.
   - `app.dock.hide()` inside `whenReady`: `isVisible()` was true at ready, false after. So hiding before ready avoids a short flash of the icon.
   - `hide()` before ready, then `app.dock.setIcon(<resources/icon.png>)` after ready: `isVisible()` stays false.
2. `NODE_OPTIONS=--require` does not run code in the Electron main process, so it cannot be used to inject the change. The spike used a throwaway clone instead.
3. Throwaway clone of this branch in `/tmp/dockspike-repo`, with the one line from Decision 1 and a probe test in `app-lifecycle.spec.ts`:
   - Probe result: background `false`, foreground `true`, unset `true`. The existing 5 lifecycle tests passed too (8 passed).
   - Without the line, the background probe failed (`isVisible()` was true). So the test catches a wrong behaviour.
   - With the hook from Decision 1b: background gave `atReady: false, now: false`; foreground gave `atReady: true, now: true`. With the hide moved into `whenReady` after the record (the flash case), background gave `atReady: true, now: false`. So the `atReady` check catches the flash, which the `now` check alone misses. In unset mode the hooks object does not exist, which is why only the background test reads the hook.
   - With the line, these background core suites passed: `navigation`, `multi-window`, `close-focused-surface`, `command-palette`, `composer-controls` (18 passed). Hiding the Dock does not break hidden-window background tests, keyboard shortcuts or multi-window flows.
