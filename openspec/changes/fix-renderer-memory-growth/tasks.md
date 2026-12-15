## 0. Bring the branch up to date

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario.
- [ ] 0.2 Run every e2e command below with the `env -u ...` prefix the specs use. A shell inside a pi runtime has `PI_GUI_PROCESS_ROLE=runtime` and other `PI_*` variables that break the app under test.

## 1. Tests first (each fails before section 2, as noted)

- [ ] 1.1 New file `apps/desktop/tests/unit/runtime-sharing.spec.ts`, test "equal runtime parts are shared at the user's scale".
  - Import `v8` from `node:v8`, `RuntimeSnapshot` (type) from `@pi-gui/session-driver/runtime-types`, and `shareEqualRuntimeParts` from `../../electron/application/runtime-sharing`.
  - Build 200 runtimes `ws-0` to `ws-199`. Each gets fresh objects from factory functions, so no two runtimes share an object: `workspace: { workspaceId, path: "/tmp/ws-N", displayName }`; 40 providers with the fields of `RuntimeProviderRecord`; 1,700 models with the fields of `RuntimeModelRecord` (`providerId`, `providerName`, `modelId`, `label`, `available`, `authType`, `reasoning`, `supportsImages`, `scope`); 10 extensions with the fields of `RuntimeExtensionRecord`; 15 skills named `global-0` to `global-14` under `/home/u/.agents/skills` and 5 skills named `project-0` to `project-4` under `/tmp/ws-N/.agents/skills`, each skill with a 400-character description; `settings: { enableSkillCommands: true, enabledModelPatterns: [] }`. Cast through `unknown` to `RuntimeSnapshot` where a field type needs it.
  - Expect `v8.serialize(input).length` above 40,000,000. Run `shareEqualRuntimeParts(input)`.
  - Expect `result` to equal `input` (`toEqual`). For every runtime expect `models`, `providers` and `extensions` to be (`toBe`) the first runtime's lists. For every runtime and each index 0 to 14 expect `skills[i]` to be the first runtime's `skills[i]`. Expect each runtime's `skills[15].filePath` to contain its own `/tmp/ws-N/`.
  - Expect `v8.serialize(result).length` below 2,000,000.
  - Fails today: the module does not exist.
- [ ] 1.2 In `apps/desktop/tests/helpers/state-push-log.ts`, add `installWindowStateLog(harness)` and `readWindowStateLog(harness)`. Entry type: `{ channel: string; kind: "reply" | "full" | "delta"; bytes: number; childRecords: number }`.
  - In `harness.electronApp.evaluate`, get `v8` with `(process as unknown as { getBuiltinModule(id: string): unknown }).getBuiltinModule("v8")`. `process.mainModule` is undefined in the test build (design spike 7).
  - Wrap every entry of `ipcMain._invokeHandlers` (as `wrapMainIpcChannels` in `electron-app.ts` reaches it) with an async wrapper that awaits the original. When the result has a `revision` field, it is the state; else when `result.state` has a `revision` field, that is the state. Log such replies with `kind: "reply"`, `bytes: v8.serialize(result).length` and `childRecords: state.orchestrationChildren?.length ?? 0`.
  - Wrap `webContents.send` of the only window. For `pi-gui:state-changed` log `kind: push.kind`, `bytes: v8.serialize(push).length`, and `childRecords`: `push.state.orchestrationChildren?.length ?? 0` for a full push, `push.delta.set?.orchestrationChildren?.length ?? 0` for a change. Call the original send.
- [ ] 1.3 New file `apps/desktop/tests/core/window-state-payload.spec.ts`, test "a window's replies and pushes carry no child records and one copy of the model list" (`test.setTimeout(240_000)`).
  - Seed like `ui-state-persistence.spec.ts` and design spike 7: `makeUserDataDir()`, `agentDir = join(userDataDir, "agent")`, `seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false })`, 10 workspaces with `realpath(await makeWorkspace(...))`. In the first: `seedNamedTextSessionFixture` for "Parent thread" and "Other thread", and 20 child threads "Child 0" to "Child 19". Write `orchestration-children/child-N.json` as `{ version: 1, child }`, where `child` has `id`, `parentWorkspaceId`, `parentSessionId` ("Parent thread"), `childWorkspaceId`, `childSessionId` ("Child N"), `title`, `goal`, `status: "complete"`, `latestTranscript`, `transcript: []`, `createdAt`, `updatedAt`, and `evidence` with one record `{ id, childThreadId: child.id, kind: "worker_report", source: "worker-reported", status: "reported", title, detail: "e".repeat(500_000), createdAt }`.
  - `launchDesktop(userDataDir, { agentDir, initialWorkspaces, testMode: "background", scrubProviderEnv: true })`. Wait until the "Other thread" row is visible.
  - `installWindowStateLog(harness)`. In the page, call `piApp.loadWorkspaceRuntime(id)` for every workspace of `piApp.getState()`, one after another.
  - `clickSession(window, "Other thread")`, wait for the header; `clickSession(window, "Parent thread")`, wait for the header. In the page, call `piApp.getState()` and return whether every value of `runtimeByWorkspace` has the same `models` array as the first, and how many runtimes there are.
  - Expect at least 10 runtimes and the same array. From `readWindowStateLog`: expect at least one entry with channel `pi-gui:select-session`, one with `pi-gui:state-request`, and one push. Expect every entry to have `childRecords` 0 and `bytes` below 1,000,000.
  - Fails today: replies hold 20 child records and are over 10 MB (spike 7).
- [ ] 1.4 New file `apps/desktop/tests/helpers/renderer-heap.ts` with `countLiveObjectsWithProperty(page: Page, property: string): Promise<number>`.
  - Open `page.context().newCDPSession(page)`. Send `HeapProfiler.enable`, then `HeapProfiler.collectGarbage` twice.
  - Collect the `HeapProfiler.addHeapSnapshotChunk` events while `HeapProfiler.takeHeapSnapshot` runs, then remove the listener and detach the session.
  - `JSON.parse` the joined chunks. Take the indices of all `strings` entries equal to `property`. Walk `nodes` with `meta.node_fields` and the `edge_count` field, and `edges` with `meta.edge_fields`. Count the edges whose type is `property` (index in `meta.edge_types[0]`) and whose `name_or_index` is one of those indices. Return the count.
- [ ] 1.5 New file `apps/desktop/tests/core/renderer-memory.spec.ts`, test "thirty thread switches keep no more app states alive than five" (`test.setTimeout(300_000)`).
  - `makeWorkspace("renderer-memory")`, `launchDesktop(await makeUserDataDir(), { initialWorkspaces: [workspacePath], testMode: "background" })`. Create "Thread 1" to "Thread 5" with `createSessionViaIpc`. Six threads would put one under "Show more".
  - For switch `i` from 1 to 30: title `Thread ${(i % 5) + 1}`; `clickSession(window, title)`; expect `.chat-header__title` to have that text. After switch 5 and switch 30: `waitForRendererToApplyReplies(window)`, then `countLiveObjectsWithProperty(window, "runtimeByWorkspace")`.
  - Expect the count after switch 30 to be at most the count after switch 5 plus 2.
  - Fails today: 15 after switch 5, 65 after switch 30 (spike 5).
- [ ] 1.6 New file `apps/desktop/tests/core/renderer-crash-recovery.spec.ts`. Shared setup: `makeWorkspace`, `launchDesktop(..., { initialWorkspaces: [workspacePath], testMode: "background" })`, `createNamedThread(window, "Thread A")`. Helper `headerText(harness)`: `harness.electronApp.evaluate` that returns `BrowserWindow.getAllWindows()[0].webContents.executeJavaScript('document.querySelector(".chat-header__title")?.textContent ?? ""').catch(() => "")`. Helper `crash(harness)`: `webContents.forcefullyCrashRenderer()` of the first window. Read the page only through main after a crash: the Playwright page object of a crashed renderer is dead.
  - Test "a crashed window reloads by itself" (`test.setTimeout(120_000)`): collect `harness.electronApp.process().stderr` chunks into a string. `crash(harness)`. `expect.poll(() => headerText(harness), { timeout: 30_000 }).toBe("Thread A")`. Expect the collected stderr to match `/\[window\] renderer gone: reason=[a-z-]+ exitCode=-?\d+/`. Fails today: the header never comes back.
  - Test "a fourth crash within a minute shows the error page, and reload brings the app back" (`test.setTimeout(180_000)`): in main, push `webContents.getURL()` to a global list on every `did-finish-load` of the first window. 4 times: `crash(harness)`; for the first 3, poll `headerText` to be "Thread A". After the 4th, poll `webContents.executeJavaScript("document.body.innerText")` to contain "pi-gui's window crashed several times in a row.", and expect `document.querySelector("#pi-crash-reload")?.textContent` to be "Reload". Expect the recorded URLs after the initial load to be 3 entries that do not start with `data:`, then 1 that does. Click with `executeJavaScript('document.querySelector("#pi-crash-reload").click()')`. Poll `headerText` to be "Thread A". Fails today: no reload after the first crash.
- [ ] 1.7 In `apps/desktop/tests/core/delta-state-pushes.spec.ts`, test "a window whose renderer crashed gets a full push after it loads again":
  - Before the crash, in main, set a global flag to false and add `webContents.once("render-process-gone", ...)` that sets it to true.
  - Replace the `isCrashed()` poll with a poll of that flag. Rename "Renamed while crashed" to "Renamed after the crash" in the event and the final check. Move `clearStatePushLog(harness)` before the crash.
  - Remove the `webContents.reload()` call. The rest stays.
  - Fails today: nothing reloads the window, so the sidebar never shows the new title.

## 2. Implementation

- [ ] 2.1 A, in `apps/desktop/electron/windows/window-owner.ts`:
  - Rename `stateForPush` to `withoutChildRecords` and export it.
  - In `projectState`, return `withoutChildRecords(projected)` on both return paths (the `remote-persist` copy and the plain one).
  - In `pushState`, pass `projected` to `update` without `stateForPush`. In `runImmediateStateAction`, pass `next` to `update` without `stateForPush`.
  - In `stateForWindow`, wrap both returns in `withoutChildRecords(...)`.
- [ ] 2.2 A, in `apps/desktop/electron/ipc/register-desktop-ipc.ts`: the `desktopIpc.stateRequest` handler returns `windows.stateForWindow(windows.windowForSender(event.sender))`.
- [ ] 2.3 B, new `apps/desktop/electron/application/runtime-sharing.ts` as in design "B. Shared runtime parts": the `WeakMap` key cache with `createHash("sha1")`, `shareList`, and `shareEqualRuntimeParts`.
- [ ] 2.4 B, in `apps/desktop/electron/application/app-store.ts`, `serializeEffectiveRuntimeState` ends with `return shareEqualRuntimeParts(runtimeByWorkspace);`. Import it from `./runtime-sharing`.
- [ ] 2.5 C, new `apps/desktop/src/lib/use-stable-callback.ts` with `useStableCallback` and `callLatest` exactly as in design "C. The window frees old states".
- [ ] 2.6 C, wrap with `useStableCallback`: `focusComposer` and `openSettings` in `apps/desktop/src/app/App.tsx`; `resetSlashUi` in `apps/desktop/src/features/conversation/hooks/use-slash-menu.tsx`.
- [ ] 2.7 C, in `apps/desktop/src/app/desktop-app-state.ts`, replace the `let overlayCache` with the `WeakMap` keyed by `model.optimistic`, as in the design.
- [ ] 2.8 C, run 1.5. While it fails, find the next link with the procedure in the design (heap snapshot from a scratch copy of the test outside the worktree, `EDGE_NAMES=runtimeByWorkspace` with `/tmp/pigui-mem/analyze.mjs`), wrap that function with `useStableCallback`, and run again. Record each function you wrapped in the commit message. Result: 1.5 passed after 2.6 and 2.7 (5 live states after switch 5 and after switch 30), so no further function was wrapped.
- [ ] 2.9 D, new `apps/desktop/electron/windows/renderer-crash-recovery.ts` as in design "D. Crash recovery".
- [ ] 2.10 D, in `apps/desktop/electron/main.ts`, `createWindow`: add `loadAppPage`, use it for the first load (keep the dev-only `openDevTools` call in the dev branch), and call `attachRendererCrashRecovery(window, loadAppPage)`.
- [ ] 2.11 D, in `window-owner.ts`, `attachStatePublisher`: the `did-finish-load` handler returns early, keeping `recovering`, when `isCrashPageUrl(window.webContents.getURL())`. In `apps/desktop/tests/unit/window-owner-pushes.spec.ts`, give the fake `webContents` a `getURL: () => "file:///index.html"`.

## 3. Verification

- [ ] 3.1 Run every scenario's `Verified by` command. All pass.
- [ ] 3.2 Regression, unit: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/window-owner-pushes.spec.ts apps/desktop/tests/unit/state-delta.spec.ts apps/desktop/tests/unit/state-copies.spec.ts apps/desktop/tests/unit/desktop-app-state.spec.ts apps/desktop/tests/unit/state-push-scheduler.spec.ts apps/desktop/tests/unit/workspace-runtime-loads.spec.ts`.
- [ ] 3.3 Regression, core (with the `env -u ...` prefix): `delta-state-pushes`, `render-scope`, `reopen-state`, `multi-window`, `model-scope-toggle`, `enabled-model-globs`, `skills-settings`, `extensions`, `new-thread-project-picker`, `composer-controls`, `sidebar-child-activity`, `instant-thread-selection`, `hydrate-recovery`.
- [ ] 3.4 `pnpm check`.

## Review fix round 1

- [ ] R1.1 Finding 1, accepted (rule 1, demonstrated defect): View > Reload on the error page leaves the Reload button inert. In `apps/desktop/electron/windows/renderer-crash-recovery.ts`, `attachRendererCrashRecovery`:
  - Delete `showCrashPage`.
  - Add `const contents = window.webContents;` and this function, which waits for a click on the document that is loaded now:

    ```ts
    const awaitReloadClick = (): void => {
      contents
        .executeJavaScript("window.__piReloadRequested", true)
        .then(
          (requested: unknown) => {
            if (requested !== true || window.isDestroyed() || !isCrashPageUrl(contents.getURL())) {
              return;
            }
            reloadTimes = [];
            return loadApp();
          },
          // The page went away before a click; its next load waits again.
          () => undefined,
        )
        .catch((error: unknown) => {
          console.error("[window] renderer recovery failed", error);
        });
    };
    contents.on("did-finish-load", () => {
      if (isCrashPageUrl(contents.getURL())) awaitReloadClick();
    });
    ```

  - In the `render-process-gone` handler, replace `showCrashPage()` with `window.loadURL(crashPageDataUrl())`. Use `contents.on(...)` for that handler too. Everything else in the handler stays.
  - Every load of the crash page, the first one and each View > Reload, now gets its own wait. The wait on a replaced document never settles (design spike 9), so it starts no load.
  - Proved by R1.3. The new steps fail on the current code at the last header check, because the button no longer loads the app (design spike 9).
- [ ] R1.2 Finding 2, accepted (rule 1, demonstrated defect): the 60-second limit reads the wall clock, so a forward clock jump allows a 4th automatic reload. In the same function, change the default of `now` from `Date.now` to `() => performance.now()`. `performance.now()` is monotonic.
  - New file `apps/desktop/tests/unit/renderer-crash-recovery.spec.ts`, test "a wall clock jump does not allow a fourth automatic reload". Import `EventEmitter` from `node:events` and `attachRendererCrashRecovery` from `../../electron/windows/renderer-crash-recovery`.
  - Fake `webContents = Object.assign(new EventEmitter(), { getURL: () => "file:///index.html", executeJavaScript: () => new Promise(() => undefined) })`. Fake window `{ webContents, isDestroyed: () => false, loadURL: async () => { pages += 1; } }`. `loadApp = async () => { loads += 1; }`.
  - Stub the wall clock: `const realNow = Date.now; let wall = realNow(); Date.now = () => wall;` and restore `Date.now = realNow` in `finally`.
  - Call `attachRendererCrashRecovery(window as never, loadApp)` with no `now` argument. Emit `webContents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 5 })` 3 times, adding 1,000 to `wall` after each. Then add 60,000 to `wall` and emit once more.
  - Expect `loads` 3 and `pages` 1. Fails on the current code with `loads` 4 and `pages` 0, because the default clock reads the stubbed `Date.now` (design spike 10).
  - This test is a regression test, not a scenario.
- [ ] R1.3 Finding 3, accepted (rule 3, a check that misses a failure inside the review bar): the e2e check passes with a mutant that ignores the Reload button and reloads by itself after 3 seconds. In `apps/desktop/tests/core/renderer-crash-recovery.spec.ts`, rewrite the body of "a fourth crash within a minute shows the error page, and reload brings the app back" to follow the reworded scenario. Keep the test name.
  - Add helpers `pageText(harness)`, which is `readPage(harness, "document.body.innerText")`, and `loadedUrls(harness)`, which reads `__piLoadedUrls` through `harness.electronApp.evaluate`. Keep the `did-finish-load` recorder, the 3 crashes with their header polls, and the 4th crash.
  - After the 4th crash: poll `pageText` to contain the crash text (30 s). Then `await new Promise((resolve) => setTimeout(resolve, 5_000));` with the comment `// An automatic reload would land in this time; the check is that none does.` Then expect `loadedUrls` to have length 4, the first 3 not starting with `data:` and the 4th starting with `data:`.
  - Call `BrowserWindow.getAllWindows()[0]!.webContents.reload()` in `harness.electronApp.evaluate`. Poll `(await loadedUrls(harness)).length` to be 5 (30 s). Poll `pageText` to contain the crash text. Expect the `#pi-crash-reload` text to be "Reload".
  - Click with `executeJavaScript('document.querySelector("#pi-crash-reload").click()')` as now. Poll `headerText` to be "Thread A" (30 s).
  - Expect `loadedUrls` to have length 6: entries 3 and 4 (0-based) start with `data:`, and entry 5 does not.
  - Design spike 9 ran this exact sequence: it fails on the reviewer's 3-second mutant (5 loads at the hold check, 4 expected), fails on the current code at the header check after the click, and passes with R1.1 2 of 2 times.
- [ ] R1.4 The spec edit in `specs/renderer-crash-recovery/spec.md` and this section are already committed. After R1.1 to R1.3, run the scenario's `Verified by` command, the new unit test, both tests in `renderer-crash-recovery.spec.ts`, the crash test in `delta-state-pushes.spec.ts`, `window-owner-pushes.spec.ts`, and `pnpm check`.

## Review fix round 2

- [ ] R2.1 Finding, accepted (rule 3, a check that misses a failure inside the review bar): after View > Reload, the test clicks at once, so an inert button on the reloaded page plus an automatic app load passes. Only the test changes. In `apps/desktop/tests/core/renderer-crash-recovery.spec.ts`, test "a fourth crash within a minute shows the error page, and reload brings the app back", right after the `expect(...).toBe("Reload")` that follows the page reload and before the click, add:

  ```ts
  // The reloaded page must not open the app by itself either.
  await new Promise((resolve) => setTimeout(resolve, 5_000));
  const heldAgain = await loadedUrls();
  expect(heldAgain).toHaveLength(5);
  expect(heldAgain[4]!.startsWith("data:")).toBe(true);
  ```

  - Nothing else in the test or the product code changes.
  - Design spike 11 ran exactly this test: it fails on the reviewer's mutant (`/tmp/pi-gui-pr151-r1-late.of7s4E`) at the new length check with 6 loads, 5 expected, and passes 2 of 2 on the fixed code.

- [ ] R2.2 The spec edit in `specs/renderer-crash-recovery/spec.md` and this section are already committed. After R2.1, run the scenario's `Verified by` command and `pnpm check`.
