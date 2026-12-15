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
