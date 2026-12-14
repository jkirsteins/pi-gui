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

- [ ] 5.1 In `apps/desktop/tests/core/custom-endpoints.spec.ts`, add the test "a custom endpoint reaches a project opened later":
  - Launch with `initialWorkspaces: [A, B]`. A is first, so it is selected and the Settings screen shows it. Poll until `state.runtimeByWorkspace[A.id]` exists.
  - Add the endpoint `ollama-local` with the same steps as the existing add test. Assert `state.runtimeByWorkspace[B.id]` is `undefined`.
  - Call `window.evaluate((id) => window.piApp.selectWorkspace(id), B.id)`. Poll until B's runtime `providers` include `ollama-local`.
  - Remove the endpoint in Settings. Poll until B's runtime `providers` no longer include `ollama-local`.

  It fails before 5.3 on the `undefined` check, because the old code refreshes every workspace.
- [ ] 5.2 In the existing test "settings lets the user add, edit, and delete an OpenAI-compatible custom endpoint", delete the two `expect.poll` blocks that read `state.runtimeByWorkspace[otherWorkspace.id]`, the `otherWorkspace` constant and `otherWorkspacePath`. Launch it with only `workspacePath`. The new test covers that check.
- [ ] 5.3 In `refreshRuntimeForAllWorkspaces` (`apps/desktop/electron/application/app-store.ts`), after setting the updated snapshot, build `workspacesToRefresh` as `[...this.runtimeByWorkspace.values()].map((runtime) => runtime.workspace).filter((workspace) => workspace.workspaceId !== updatedWorkspaceId)`. Call `this.driver.runtimeSupervisor.refreshRuntime(workspace)` for each, set the results by `workspace.workspaceId`, and keep the logging of failures (with `workspace.path`).
- [ ] 5.4 Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/custom-endpoints.spec.ts`. Commit and push.

## 6. Regression runs

- [ ] 6.1 Run `pnpm check`.
- [ ] 6.2 Run `pnpm --dir apps/desktop run test:e2e:core` (the whole core suite; the `runtime-processes` spec requires it to pass).
- [ ] 6.3 Fix a test that fails only because it read the runtime of a workspace it never showed: make it select that workspace or open its picker first. Fix a test that fails only because it wrote a session file after launch and expected the app to find it: seed the file before launch and give its folder at launch. Delete a test whose subject is discovering threads made outside pi-gui. Do not change product code to bring preloading or rescans back. Report any other failure to the designer before changing code. Commit and push.
