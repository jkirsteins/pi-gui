## 1. Live saves keep the thread's provider

- [x] 1.1 In `packages/pi-sdk-driver/test/session-supervisor-persist.test.mts`, add the test "a saved live thread keeps its provider". Change `makeCountingCatalog` so it also keeps every entry passed to `upsertSession` (an `entries` array next to `calls`). Give `drive` an optional `config` argument that it sets on the record. Drive a `message_end` event once with `config: { provider: "openai", modelId: "gpt-5" }` and once with no config. Assert that the first saved entry has `provider === "openai"` and that the second has no `provider` key. It fails before 1.2 because `upsertSnapshotEntry` writes no provider.
- [x] 1.2 In `packages/pi-sdk-driver/src/session-supervisor.ts`, `upsertSnapshotEntry`: add `...(snapshot.config?.provider ? { provider: snapshot.config.provider } : {})` to the entry passed to `upsertSession`.
- [x] 1.3 Run `pnpm build:shared && node --test --test-name-pattern "a saved live thread keeps its provider" packages/pi-sdk-driver/test/session-supervisor-persist.test.mts`. Commit with the OpenSpec change folder `openspec/changes/lean-startup-loading/`, then push and open the draft pull request with `--base jk`.

## 2. Worktree refresh inspects owner folders only

- [x] 2.1 Create `apps/desktop/tests/unit/worktree-sync.spec.ts` with the test "task worktrees are not inspected". Import `syncAndListWorktrees` from `apps/desktop/electron/workspace/app-store-worktree.ts`. Pass a fake store cast with `as never`:
  - `worktreeManager.inspectWorkspace` and `worktreeManager.refreshWorktrees` record the path they get. `inspectWorkspace` resolves `{ canonicalPath: path, commonDir: join(path, ".git") }`.
  - `isAppWorktreePath(path)` resolves `path.startsWith("/wt/")`.
  - `catalogStore.worktrees.replaceWorkspaceWorktrees` resolves `undefined`, and `catalogStore.worktrees.listWorktrees` resolves `{ worktrees: [] }`.
  - The folder list is `/repo` plus `/wt/a` to `/wt/e`, each with `workspaceId` equal to its path, `displayName`, `sortOrder` (0 to 5) and `lastOpenedAt`.

  Assert that `inspectWorkspace` and `refreshWorktrees` were each called with only `/repo`. It fails before 2.2 because every folder is inspected.

- [x] 2.2 In `syncAndListWorktrees` (`apps/desktop/electron/workspace/app-store-worktree.ts`): in the `inspected` map, first compute `isAppWorktree = await store.isAppWorktreePath(workspace.path)`. Call `store.worktreeManager.inspectWorkspace(workspace)` only when `isAppWorktree` is false. For an app worktree, set `isMainCheckout: false` without inspecting. Leave the rest of the function unchanged.
- [x] 2.3 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/worktree-sync.spec.ts -g "task worktrees are not inspected"`. Commit and push.

## 3. Launch and open read no session files

- [x] 3.1 Create `apps/desktop/tests/core/lean-startup.spec.ts` with a shared helper `launchFromSavedCatalog(envOverrides?)`. It does the following:
  - Seed an agent dir with `seedAgentDir` (from `tests/helpers/electron-app.ts`). Make 41 folders with `makeWorkspace`: A, B, C, D, E, F, G, H and 33 more. Each gets one thread from `seedLongSessionFixture` with a unique title.
  - D gets a project skill at `.pi/skills/d-skill/SKILL.md` and E gets one at `.pi/skills/e-skill/SKILL.md`, in the same format as the skills in `tests/core/skills-settings.spec.ts`.
  - First launch: start with `initialWorkspaces` set to all 41 folders, A first. Wait until all 41 threads are listed. Select A's thread with `selectSession`, then close the harness, so the catalog and the saved selection are written.
  - Second launch: same user data dir and agent dir, `initialWorkspaces: []`, and `envOverrides` passed through. Return the harness, the window, the user data dir and the workspace ids.
- [x] 3.2 In that file, add the test "launch with many saved workspaces touches only the selected one". Launch with `launchFromSavedCatalog({ PI_GUI_LAG_PROBE: "1", PI_APP_TEST_LAG_PROBE_INTERVAL_MS: "3600000" })`, the `ONE_SUMMARY_ENV` of `tests/core/lag-probe.spec.ts`.
  - Poll `getDesktopState` until `state.runtimeByWorkspace[A.id]?.models.length > 0`. In that same state, assert `Object.keys(state.runtimeByWorkspace)` equals `[A.id]`.
  - Call `window.evaluate((id) => window.piApp.selectWorkspace(id), B.id)`. Poll until `state.selectedWorkspaceId === B.id`. In that same state, assert the sorted keys of `runtimeByWorkspace` equal the sorted `[A.id, B.id]`.
  - Take C's `path` from the state (the canonical path the catalog stores). Call `window.evaluate((path) => window.piApp.addWorkspacePath(path), C.path)`. Poll until `state.selectedWorkspaceId === C.id`.
  - Find the session file of C's selected thread with `sessionFilePathFromCatalog` (from `tests/helpers/session-file.ts`) and append a user message "Focus check" with `appendMessagesToSessionFile`. Call `triggerWindowActivation(harness)` (from `tests/helpers/electron-app.ts`). Wait until the transcript (test id `transcript`) contains "Focus check". This proves the focus work ran before quit.
  - Close the harness. Read the records with `readRecordings(userDataDir)` from `tests/helpers/lag-probe-records.ts`. Take the `summary` records with `process === "main"`. Assert at least one exists, so a missing recording cannot pass. Sum `sections["driver:syncWorkspace"]?.calls ?? 0` and `sections["driver:reconcileWorkspace"]?.calls ?? 0` over them, and assert both sums are 0.

  It fails before 3.3 to 3.7: the old code calls `driver:syncWorkspace` for all 41 folders at launch, again for B and again for C, calls `driver:reconcileWorkspace` on focus, and its refresh after `selectWorkspace` loads all 41 runtimes before it publishes B as selected.

- [x] 3.3 In `initializeInternal` (`apps/desktop/electron/application/app-store.ts`), keep the loop that reports unavailable folders for every entry of `workspacesToSync`. Push a folder to `this.startupSyncTargets` only when it is one of `initialWorkspacePaths` (build a `Set` from that array before the loop). Keep the early return in `startStartupSync`, so a launch with no folders given starts no background sync and no background refresh. Leave the rest of `startStartupSync` as it is.
- [x] 3.4 In `refreshStateNow`, delete `secondaryWorkspacesToLoad`, `secondaryRuntimeLoads` and their `forEach`. Keep the load of the selected workspace's runtime.
- [x] 3.5 In `apps/desktop/electron/workspace/app-store-workspace.ts`:
  - In `selectWorkspace`, replace `return syncWorkspace(store, workspaceId, { ... })` with `return store.refreshState({ ... })`, with the same options.
  - In `addWorkspace`, for an `existing` folder, replace `return syncWorkspace(store, existing.id, { ... })` with `return store.refreshState({ ... })`, with the same options.
  - Delete the `syncWorkspace` helper function at the end of the file.
  - Delete `syncCurrentWorkspace`: the function, its entry in the owner interface and in the object `createWorkspaceOwner` returns. Also delete `syncCurrentWorkspace` from `desktopIpc` and the API interface in `apps/desktop/contracts/ipc.ts`, from `apps/desktop/electron/preload.ts`, and its `ipcMain.handle` and `WorkspaceOwner` type entry in `apps/desktop/electron/ipc/register-desktop-ipc.ts`.
  - In `addWorkspace`, delete `hadNoWorkspaces` and the `if (hadNoWorkspaces) { ... }` block. Delete `setRuntimeSnapshot` and `refreshRuntime` from `WorkspaceOwnerHost`, the now unused `RuntimeSnapshot` import, and the two matching entries in the `createWorkspaceOwner({ ... })` call in `app-store.ts`.
- [x] 3.6 Focus: in `reconcileWorkspaceFromDisk` (`app-store.ts`), delete the `driver.reconcileWorkspace` call and the comment above it. Leave the rest of the method unchanged: `invalidateSessionSchemaInfoForWorkspace`, `reloadSettingsIfChangedOnFocus`, `refreshState({ persistState: false })` and `reloadSelectedTranscriptIfChangedOnFocus`. Update the section comment "CLI <-> GUI reconcile" to say focus picks up settings edits and the selected transcript.
- [x] 3.7 Driver: delete `reconcileWorkspace` from `SessionSupervisor` (`packages/pi-sdk-driver/src/session-supervisor.ts`), `PiSdkDriver` (`pi-sdk-driver.ts`), `WORKSPACE_METHODS` (`process/protocol.ts`) and `RuntimeDriver` (`apps/desktop/electron/runtime/runtime-driver.ts`). Delete the tests "reconcile preserves the persisted workspace display name" and "reconcile does not register a workspace that was already removed" in `packages/pi-sdk-driver/test/catalog-integration.test.mts`.
- [x] 3.8 Delete the tests that check the removed discovery: "surfaces a CLI-created session on window focus" in `apps/desktop/tests/core/external-change-sync.spec.ts` and "a thread waiting on a question stays running when the window regains focus" in `apps/desktop/tests/core/question-card-reply.spec.ts`. Delete helpers that become unused.
- [ ] 3.9 Run the command of 3.2: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lean-startup.spec.ts -g "launch with many saved workspaces touches only the selected one"`. Also run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/open-folder.spec.ts apps/desktop/tests/core/external-change-sync.spec.ts apps/desktop/tests/core/question-card-reply.spec.ts` and `pnpm build:shared && node --test packages/pi-sdk-driver/test/catalog-integration.test.mts`. Commit and push.

## 4. A workspace's runtime loads when it is first shown

- [x] 4.1 In `lean-startup.spec.ts`, add the test "selecting a thread in another workspace loads its runtime". Use `launchFromSavedCatalog()`, then `selectSession` on D's thread. Poll until `state.runtimeByWorkspace[D.id]` exists, its `skills` include one named `d-skill`, and its `models` are not empty. Then assert the composer does not contain the text "Starting pi...". This uses the existing hydration path, so it passes once group 3 is done. It guards that path now that nothing preloads.
- [x] 4.2 In `lean-startup.spec.ts`, add the test "the settings, skills, extensions and new thread screens load the project they show". Use `launchFromSavedCatalog()`. Then, in order:
  - Open the Skills screen and pick E in its project picker, using the same steps as `tests/core/skills-settings.spec.ts`. Assert that the Skills screen lists `e-skill`, and poll until `state.runtimeByWorkspace[E.id].models.length > 0`.
  - Open the Extensions screen (test id `extensions-surface`, opened as in `tests/core/extensions.spec.ts`) and pick H in its project picker. Poll until `state.runtimeByWorkspace[H.id].models.length > 0`.
  - Open Settings, switch to "Per repo" in Settings > General, open Settings > Models and pick G in the workspace picker, using the helpers `openSettings`, `openSettingsSection` and `settingsWorkspacePicker` of `tests/core/model-scope-toggle.spec.ts` (copy them into the new file). Poll until `state.runtimeByWorkspace[G.id].models.length > 0`.
  - Open New thread and pick F in the project picker (test id `new-thread-project-picker`), using the steps of `tests/core/new-thread-project-picker.spec.ts`. Poll until `state.runtimeByWorkspace[F.id].models.length > 0`, and assert that the New thread composer does not contain "Starting pi...".

  Before each pick, assert that the picked project has no `runtimeByWorkspace` entry yet. It fails before 4.3 to 4.5.

- [x] 4.3 Main: in `apps/desktop/electron/application/app-store.ts`, add `async loadWorkspaceRuntime(workspaceId: string): Promise<void>`. It awaits `this.initialize()`, then `this.ensureRuntimeLoaded(workspaceId)`, and returns if `this.runtimeByWorkspace` still has no entry for the id (unknown workspace). Then it sets `this.state = { ...this.state, runtimeByWorkspace: await this.serializeRuntimeStateForCurrentWorkspaces(), revision: this.state.revision + 1 }` and calls `this.emit()`.
- [x] 4.4 IPC:
  - In `apps/desktop/contracts/ipc.ts`, add `loadWorkspaceRuntime: "pi-gui:load-workspace-runtime"` to `desktopIpc`, and `loadWorkspaceRuntime(workspaceId: string): Promise<void>;` to the API interface next to `refreshRuntime`.
  - In `apps/desktop/electron/preload.ts`, add `loadWorkspaceRuntime: (workspaceId: string) => ipcRenderer.invoke(desktopIpc.loadWorkspaceRuntime, workspaceId) as Promise<void>`.
  - In `apps/desktop/electron/ipc/register-desktop-ipc.ts`, add `"loadWorkspaceRuntime"` to `SettingsOwner`. Register `ipcMain.handle(desktopIpc.loadWorkspaceRuntime, (event, rawWorkspaceId: unknown) => { requireWorkspacePath(event, rawWorkspaceId); return owners.settings.loadWorkspaceRuntime(expectNonEmptyString(rawWorkspaceId, "workspaceId")); })`.
- [x] 4.5 Renderer: in `apps/desktop/src/app/App.tsx`, right after the `useNewThreadController({ ... })` call, add:
  - `const shownWorkspaceId` = `newThread.workspace?.id` when `snapshot?.activeView` is `"new-thread"`, `settingsWorkspaceId` when it is `"settings"`, `skillsWorkspaceId` when it is `"skills"`, `extensionsWorkspaceId` when it is `"extensions"`, and `undefined` otherwise (an empty id counts as `undefined`).
  - `const shownRuntimeLoaded = Boolean(shownWorkspaceId && snapshot?.runtimeByWorkspace[shownWorkspaceId]);`
  - A `useEffect` with deps `[shownWorkspaceId, shownRuntimeLoaded]`. It returns when `shownWorkspaceId` is undefined or `shownRuntimeLoaded` is true. Otherwise it calls `window.piApp?.loadWorkspaceRuntime(shownWorkspaceId)` and logs a rejection with `console.error("[renderer] loading the workspace runtime failed", error)`.

  Only the active view's project is loaded. This matters because the New thread controller is always mounted.

- [x] 4.6 Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lean-startup.spec.ts`. All three tests must pass. Commit and push.

## 5. A change for every workspace refreshes only loaded runtimes

- [x] 5.1 In `apps/desktop/tests/core/custom-endpoints.spec.ts`, add the test "a custom endpoint reaches a project opened later":
  - Launch with `initialWorkspaces: [A, B]`. A is first, so it is selected and the Settings screen shows it. Poll until `state.runtimeByWorkspace[A.id]` exists.
  - Add the endpoint `ollama-local` with the same steps as the existing add test. Assert `state.runtimeByWorkspace[B.id]` is `undefined`.
  - Call `window.evaluate((id) => window.piApp.selectWorkspace(id), B.id)`. Poll until B's runtime `providers` include `ollama-local`.
  - Remove the endpoint in Settings. Poll until B's runtime `providers` no longer include `ollama-local`.

  It fails before 5.3 on the `undefined` check, because the old code refreshes every workspace.

- [x] 5.2 In the existing test "settings lets the user add, edit, and delete an OpenAI-compatible custom endpoint", delete the two `expect.poll` blocks that read `state.runtimeByWorkspace[otherWorkspace.id]`, the `otherWorkspace` constant and `otherWorkspacePath`. Launch it with only `workspacePath`. The new test covers that check.
- [x] 5.3 In `refreshRuntimeForAllWorkspaces` (`apps/desktop/electron/application/app-store.ts`), after setting the updated snapshot, build `workspacesToRefresh` as `[...this.runtimeByWorkspace.values()].map((runtime) => runtime.workspace).filter((workspace) => workspace.workspaceId !== updatedWorkspaceId)`. Call `this.driver.runtimeSupervisor.refreshRuntime(workspace)` for each, set the results by `workspace.workspaceId`, and keep the logging of failures (with `workspace.path`).
- [x] 5.4 Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/custom-endpoints.spec.ts`. Commit and push.

## 6. Regression runs

- [x] 6.1 Run `pnpm check`.
- [x] 6.2 Run `pnpm --dir apps/desktop run test:e2e:core` (the whole core suite; the `runtime-processes` spec requires it to pass).
- [x] 6.3 Fix a test that fails only because it read the runtime of a workspace it never showed: make it select that workspace or open its picker first. Fix a test that fails only because it wrote a session file after launch and expected the app to find it: seed the file before launch and give its folder at launch. Delete a test whose subject is discovering threads made outside pi-gui. Do not change product code to bring preloading or rescans back. Report any other failure to the designer before changing code. Commit and push.

## Review fix round 1

Shared test harness for 7.1 and 7.2: `app-store.ts` cannot be imported by a Playwright unit test (its `@pi-gui/pi-sdk-driver` source import fails with "exports is not defined in ES module scope"). `jiti` (already a devDependency of `apps/desktop`) loads it. The tests call the real `DesktopAppStore.prototype` methods with a stub `this`. Spiked in `/tmp/lean-fix-spike/copy`: both tests fail on PR head 266cbffa and pass with the fixes below.

- [x] 7.1 Rule 2 (reviewer finding 1, `app-store.ts:2310`): a runtime load overwrites state that changed while it waited.
  - Test first. Create `apps/desktop/tests/unit/workspace-runtime-loads.spec.ts`. Add a helper `storePrototype()` that does `createJiti(__filename).import(resolve(__dirname, "../../electron/application/app-store.ts"))` and returns `DesktopAppStore.prototype` typed as `Record<string, (...args: unknown[]) => Promise<unknown>>`. Add the test "a runtime load keeps a change made while it waits":
    - The stub `this` has `state: { workspaces: [{ id: "A", name: "Old" }], runtimeByWorkspace: {}, revision: 1 }`, `runtimeByWorkspace: new Map()`, `initialize: async () => {}`, `ensureRuntimeLoaded: async (id) => stub.runtimeByWorkspace.set(id, { id })`, `serializeRuntimeStateForCurrentWorkspaces: () => new Promise((r) => (release = r))` and `emit: () => stub.state`.
    - Call `loadWorkspaceRuntime` on it with `"B"` and do not await it. Poll until `release` is a function. Set `stub.state = { ...stub.state, workspaces: [{ id: "A", name: "New" }], revision: 2 }`. Call `release({ B: { id: "B" } })` and await the load.
    - Assert `stub.state.workspaces[0].name === "New"` and `stub.state.runtimeByWorkspace` equals `{ B: { id: "B" } }`.
    - It fails before the fix: the object literal spreads the old `this.state` before the `await`, so it gets "Old".
  - Fix, in `loadWorkspaceRuntime` (`apps/desktop/electron/application/app-store.ts`): `const runtimeByWorkspace = await this.serializeRuntimeStateForCurrentWorkspaces();` first, then `this.state = { ...this.state, runtimeByWorkspace, revision: this.state.revision + 1 };`, then `this.emit()`. This is the pattern `hydrateSelectedSessionAfterSelection` already uses. No queue and no new layer.
- [x] 7.2 Rule 2 (reviewer finding 2, `app-store.ts:3023`): a change for every workspace misses a first load already in flight.
  - Test first. In `workspace-runtime-loads.spec.ts`, add the test "a global runtime change reaches a first load in flight":
    - `ref(id)` returns `{ workspaceId: id, path: "/tmp/" + id, displayName: id }`.
    - The stub `this` has `runtimeByWorkspace: new Map([["A", { workspace: ref("A"), tag: "old" }]])`, `runtimeGeneration: 0`, `workspaceRefFromState: ref`, `seedSettingsMtimeBaseline: async () => {}`, and `driver.runtimeSupervisor` with `getRuntimeSnapshot: (ws) => new Promise((r) => (release = () => r({ workspace: ws, tag: "old" })))` and `refreshRuntime: async (ws) => ({ workspace: ws, tag: "new" })`.
    - Call `ensureRuntimeLoaded` with `"B"` and do not await it. Poll until `release` is a function. Await `refreshRuntimeForAllWorkspaces` with `"A"` and `{ workspace: ref("A"), tag: "new" }`. Call `release()` and await the load.
    - Assert `stub.runtimeByWorkspace.get("B").tag === "new"`.
    - It fails before the fix: the fan-out does not see B, and the load stores the snapshot built from the old settings ("old").
  - Fix, in `app-store.ts`:
    - Add the field `private runtimeGeneration = 0;` next to `runtimeByWorkspace`, with the one-line comment `/** Raised by every change to all workspaces' runtimes, so a first load in flight reloads. */`.
    - In `refreshRuntimeForAllWorkspaces`, add `this.runtimeGeneration += 1;` as the first line, before it sets the updated snapshot and lists the loaded runtimes.
    - In `ensureRuntimeLoaded`, build `const ref = { workspaceId: ws.workspaceId, path: ws.path, displayName: ws.displayName };` and `const generation = this.runtimeGeneration;`. Then `let snapshot = await this.driver.runtimeSupervisor.getRuntimeSnapshot(ref);`, and when `generation !== this.runtimeGeneration`, `snapshot = await this.driver.runtimeSupervisor.refreshRuntime(ref);`. Then set it as today.
    - Custom endpoints and global add-on switches all go through `refreshRuntimeForAllWorkspaces`, so this one counter covers both.
- [x] 7.3 Rule 1 (reviewer finding 3, `app-store-workspace.ts:214`): adding a known folder through a symlink scans it.
  - Test first. Create `apps/desktop/tests/unit/add-known-folder.spec.ts` with the test "adding a known folder through a symlink reads no session files":
    - Make a temp dir with `mkdtemp` and take its `realpath`. Create `project` in it, and a symlink `alias` to `project` (type `"dir"`).
    - Call `createWorkspaceOwner(host as never).addWorkspace(alias)`. The `host` has: `initialize: async () => {}`; `workspaceState: () => ({ selectedWorkspaceId: "", selectedSessionId: "", activeView: "threads", workspaces: [{ id: folder, path: folder, name: "project", sessions: [] }] })`; `driver.syncWorkspace`, which records its path and throws `new Error("scanned")`; `refreshState`, which records its options and resolves `{}`; `withErrorHandling: (fn) => fn()`; and `emit: () => ({})`.
    - Assert that no `syncWorkspace` call was recorded, and that `refreshState` got one call whose options contain `selectedWorkspaceId: folder`.
    - It fails before the fix with "scanned".
  - Fix, in `addWorkspace` (`apps/desktop/electron/workspace/app-store-workspace.ts`): compute `const canonicalPath = await realpath(resolve(normalizedPath)).catch(() => normalizedPath);` and match `existing` on `workspace.path === canonicalPath`. Add the comment `// The catalog stores real paths, so a symlink to a known folder finds it.` and import `realpath` from `node:fs/promises` and `resolve` from `node:path`. A new folder still goes to `driver.syncWorkspace(normalizedPath)` as today.
- [x] 7.4 Rule 3 (reviewer finding 4, `custom-endpoints.spec.ts:284`): the removal step deletes from B, so it never tests the fan-out.
  - Contract change: the scenario "A custom endpoint reaches a project opened later" now says the user selects project A again before removing, and that neither runtime lists the endpoint afterward. The designer edited the delta spec. Commit `openspec/changes/lean-startup-loading/specs/startup-loading/spec.md` with this fix.
  - Test fix in "a custom endpoint reaches a project opened later": before the second `openProvidersSettings(window)`, call `window.evaluate((id) => globalThis.window.piApp!.selectWorkspace(id), workspaceARecord.id)` and poll until `(await getDesktopState(window)).selectedWorkspaceId === workspaceARecord.id`. The Settings shortcut opens Settings on the selected root project, so the removal now runs on A. After the removal, poll until neither `providerIds(workspaceARecord.id)` nor `providerIds(workspaceBRecord.id)` contains `"ollama-local"`.
  - Why it fails without the fan-out: B is loaded but is not the Settings project, so only `refreshRuntimeForAllWorkspaces` can update it. The reviewer's mutation (an empty fan-out list) leaves B listing the endpoint.
- [x] 7.5 Rule 3 (reviewer finding 5, `session-supervisor-persist.test.mts:115`): the test passes when a thread with no model is not saved at all.
  - Test fix in "a saved live thread keeps its provider": assert `withModel.entries.length === 1` and `withoutModel.entries.length === 1` before the provider checks. Replace `!("provider" in (withoutModel.entries[0] ?? {}))` with `!("provider" in withoutModel.entries[0]!)`. No product change. With the reviewer's mutation (skip the upsert for a thread with no model), the length check fails.
- [x] 7.6 Run:
  - `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-runtime-loads.spec.ts apps/desktop/tests/unit/add-known-folder.spec.ts`
  - `pnpm build:shared && node --test --test-name-pattern "a saved live thread keeps its provider" packages/pi-sdk-driver/test/session-supervisor-persist.test.mts`
  - `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/custom-endpoints.spec.ts apps/desktop/tests/core/lean-startup.spec.ts`
  - `pnpm check`

  Commit and push.

Refuted: none. All five findings meet a blocking rule. The two NOTE findings go to the backlog through the lead.

## Review fix round 2

- [x] 8.1 Rule 2 (reviewer finding, `app-store.ts:4115`): the counter is checked once, so a second change for every workspace that lands during the retry's `await` is missed, and the retry's old snapshot is stored.
  - Test first. In `apps/desktop/tests/unit/workspace-runtime-loads.spec.ts`, add the test "two global runtime changes reach a first load in flight". Use the same `storePrototype`, `until` and `ref` helpers as the test before it.
    - A variable `config` starts as `"v0"`.
    - The stub `this` has `runtimeByWorkspace: new Map([["A", { workspace: ref("A"), tag: "v0" }]])`, `runtimeGeneration: 0`, `workspaceRefFromState: ref` and `seedSettingsMtimeBaseline: async () => {}`.
    - `driver.runtimeSupervisor.getRuntimeSnapshot(workspace)` captures `const tag = config` when it is called. It returns a promise that resolves `{ workspace, tag }` when the test calls `releaseLoad()`.
    - `driver.runtimeSupervisor.refreshRuntime(workspace)` also captures `config` when it is called and counts its calls. The first call waits for `releaseRetry()`. Every later call resolves at once with `{ workspace, tag }`.
    - `globalChange(tag)` sets `config = tag`, then awaits `refreshRuntimeForAllWorkspaces` on the stub with `"A"` and `{ workspace: ref("A"), tag }`.
    - Steps:
      1. Call `ensureRuntimeLoaded` with `"B"` and do not await it. Wait until `releaseLoad` is set.
      2. `await globalChange("v1")`, then `releaseLoad()`. Wait until `releaseRetry` is set.
      3. `await globalChange("v2")`, then `releaseRetry()`, then await the load.
    - Assert `runtimeByWorkspace.get("B").tag === "v2"`.
    - Spiked in `/tmp/lean-fix-spike/copy2`. On b7063cef it fails with Received "v1". With the fix it passes, and so do the two existing tests in the file.
  - Fix, in `ensureRuntimeLoaded` (`apps/desktop/electron/application/app-store.ts`): replace the `if` with a loop.
    ```ts
    let generation = this.runtimeGeneration;
    let snapshot = await this.driver.runtimeSupervisor.getRuntimeSnapshot(ref);
    while (generation !== this.runtimeGeneration) {
      generation = this.runtimeGeneration;
      snapshot = await this.driver.runtimeSupervisor.refreshRuntime(ref);
    }
    this.runtimeByWorkspace.set(workspaceId, snapshot);
    ```
    Leave `refreshRuntimeForAllWorkspaces` as it is.
  - Why this closes the class, for any number of changes and any interleaving:
    - A change for every workspace finishes its settings write before it calls `refreshRuntimeForAllWorkspaces`.
    - That method raises the counter and lists the stored runtimes in the same synchronous step.
    - The load stores a snapshot only when the counter did not move during the request that built it, and there is no `await` between that check and the store. So the stored snapshot came from a request that started after every earlier change was written.
    - A change that raises the counter after the store finds B in the map, and its fan-out refreshes B.
    - The loop ends, because each extra turn needs one more change for every workspace while the request is in flight.
- [x] 8.2 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workspace-runtime-loads.spec.ts` and `pnpm check`. Commit and push.

Refuted: none.
