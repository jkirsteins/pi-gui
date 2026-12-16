## Context

At launch, `initializeInternal` (`apps/desktop/electron/application/app-store.ts`) builds the window from the saved catalog with `refreshState({ loadRuntimes: false, refreshWorktrees: true })`. It also starts hydrating the restored thread, which loads that thread's workspace runtime (`startSelectedSessionHydration` -> `ensureRuntimeLoaded`). Then `startStartupSync` runs in the background:

1. It calls `driver.syncWorkspace` for every catalog workspace. In the workspace runtime process, `syncWorkspaceNow` (`packages/pi-sdk-driver/src/session-supervisor.ts`) calls `SessionManager.list(path)`. That parses every line of every session file. Then `lastModelProvider` reads each file a second time. The result replaces the workspace's catalog entries.
2. It calls `refreshState({ refreshWorktrees: true, ... })`. In `refreshStateNow` this loads the selected workspace's runtime snapshot (`ensureRuntimeLoaded`). Then it loads the snapshot of every other workspace (`secondaryWorkspacesToLoad`, `Promise.allSettled`) before it publishes. `serializeEffectiveRuntimeState` sends all snapshots to the renderer in `runtimeByWorkspace`.

The preload of every runtime came from commit 3a8216cd ("Preload runtime for first-folder settings"). The Settings screens pick a project in the renderer, and main did not know which project they showed. The same commit added a runtime preload to `addWorkspace` for the first folder.

The thread list is rescanned from disk in three more places, all to find threads made outside pi-gui:

- `selectWorkspace` and `addWorkspace` for a known folder (`app-store-workspace.ts`) call the `syncWorkspace` helper, which calls `driver.syncWorkspace`.
- Window focus (`handleWindowActivation` -> `reconcileWorkspaceFromDisk`) calls `driver.reconcileWorkspace` for the selected workspace. The comment says: "so a CLI-created session appears".
- `syncCurrentWorkspace` is an IPC request that no renderer code calls.

The catalog stays correct without them: pi-gui writes every thread it creates to the catalog when it creates it, and saves it again on every agent event (`persistSnapshot`).

## What reads each load

| Load                                                                                                         | Who reads the result                                                                                                                                                                                                                                                                                                                                    | Needed?                                                                                             | Decision                                                                                            |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Session scan of every workspace at launch                                                                    | The catalog that the sidebar lists. Today the catalog already matches disk (spike 3). The scan only adds threads made outside pi-gui, removes threads whose file is gone, refreshes previews and times, and puts back `provider`, which live saves drop (spike 4).                                                                                      | No. The user does not want outside threads.                                                         | Delete. Keep the scan only for folders given at launch. Save `provider` on live saves.              |
| Rescan on workspace select and on re-adding a known folder                                                   | Same, for one workspace.                                                                                                                                                                                                                                                                                                                                | No, for the same reason.                                                                            | Delete. Both call `refreshState` directly.                                                          |
| Thread rescan on window focus (`driver.reconcileWorkspace`)                                                  | Same, for the selected workspace.                                                                                                                                                                                                                                                                                                                       | No, for the same reason.                                                                            | Delete, with the driver method.                                                                     |
| `syncCurrentWorkspace` request                                                                               | Nothing in the renderer.                                                                                                                                                                                                                                                                                                                                | No.                                                                                                 | Delete.                                                                                             |
| Runtime snapshot of every other workspace                                                                    | Renderer: `App.tsx` (selected workspace only), `secondary-surfaces.tsx` (the project the Settings, Skills or Extensions picker shows), `use-new-thread-controller.tsx` (the project the New thread picker shows). Main: the selected thread's composer and extension tool labels. The sidebar model mark reads the catalog's `provider`, not a runtime. | No. Only the selected workspace's.                                                                  | Delete the pre-pass. Load on first show through `ensureRuntimeLoaded`. The screens ask main for it. |
| First-folder runtime preload in `addWorkspace`                                                               | Settings for the first folder.                                                                                                                                                                                                                                                                                                                          | No. `addWorkspace` selects the folder, and the refresh loads the selected runtime.                  | Delete.                                                                                             |
| Model scoping (`scopeModels`, per-repo settings)                                                             | `serializeEffectiveRuntimeState`. It already skips workspaces without a loaded runtime. Per-repo settings read one `.pi/settings.json` per project (6 files).                                                                                                                                                                                           | Only for loaded runtimes.                                                                           | Keep. It shrinks by itself once fewer runtimes load.                                                |
| Worktree refresh (`syncAndListWorktrees`)                                                                    | The sidebar's worktree rows.                                                                                                                                                                                                                                                                                                                            | Yes, once. A second run now happens only when folders are given at launch, which may own worktrees. | Keep. Run git only in folders that are not app task worktrees.                                      |
| Global refresh of every runtime (`refreshRuntimeForAllWorkspaces`), after a custom endpoint or add-on change | `runtimeByWorkspace`                                                                                                                                                                                                                                                                                                                                    | It would load all 192 workspaces at once and undo this change.                                      | Refresh only loaded runtimes.                                                                       |
| Focus: settings file check, state refresh and selected transcript reload                                     | Runtime settings edited by hand. The selected runtime when nothing else loaded it. The selected thread's transcript and the MCP card tests (see "Left in place").                                                                                                                                                                                       | Yes. A few `stat` calls and one refresh.                                                            | Keep as today.                                                                                      |
| Unavailable folder check (`unavailableStartupWorkspace`, one `stat` per workspace)                           | The startup diagnostics banner.                                                                                                                                                                                                                                                                                                                         | Yes. It costs milliseconds.                                                                         | Keep.                                                                                               |
| Pull request units (`pullRequestUnits`, two `stat` calls per workspace)                                      | The pull request chip on task rows.                                                                                                                                                                                                                                                                                                                     | Yes. It costs milliseconds.                                                                         | Keep.                                                                                               |

## Spikes

All spikes ran in `/tmp/lean-spike/`, outside the worktree, against the user's real data, read only. They used the installed `@earendil-works/pi-coding-agent` 1.8.0 from the primary checkout, on macOS (M-series), Node 26.4.

### Spike 1: cost of the startup session scan (`scan.mjs`)

`SessionManager.list` for all 191 catalog workspaces, then a full read of each file (what `lastModelProvider` does).

| Run | Files | Data   | `SessionManager.list` | Second read | Process RSS after |
| --- | ----- | ------ | --------------------- | ----------- | ----------------- |
| 1   | 695   | 540 MB | 8,642 ms              | 3,829 ms    | 2,002 MB          |
| 2   | 695   | 540 MB | 7,260 ms              | 2,898 ms    | 2,624 MB          |

`SessionManager.list` for the selected project alone (`~/Projects/pi-gui`, 5 files): 47 ms.

### Spike 2: cost of runtime snapshots (`runtime.ts`)

`RuntimeSupervisor.getRuntimeSnapshot` with a copy of `~/.pi/agent` (sessions left out, packages linked), run with `jiti`. The spike had no pi-gui built-in extensions, so the real app costs more.

| Workspaces | First snapshot | Each further snapshot | Total  | Snapshot JSON | Models | RSS    |
| ---------- | -------------- | --------------------- | ------ | ------------- | ------ | ------ |
| 1          | 975 ms         | -                     | 975 ms | 367 KB        | 1,682  | 229 MB |
| 191        | 896 ms         | 351 ms                | 67.6 s | 367 KB each   | 1,682  | 392 MB |

So 191 snapshots put about 70 MB of JSON into main's state. Main diffs it with `isDeepStrictEqual` per window on each push (`apps/desktop/electron/windows/state-delta.ts`). `applyModelSettingsSnapshot` builds a new object for every workspace on every refresh, so the diff walks all of them. This matches the reported 45 to 55 s wait, 1.4 -> 2.2 GB in main, and the high CPU after pi was idle.

### Spike 3: does the full scan change anything today (`diff.mjs`)

For each catalog workspace: get pi's session folder with `SessionManager.create(path).getSessionDir()` (it only computes paths and writes nothing), list its `.jsonl` names, and compare them with the catalog's `sessionFilePath` values in that folder.

Result: 192 workspaces in 16 ms. 0 workspaces differ. So the full scan at launch changes no thread list on today's data. The scan only matters for threads made outside pi-gui, which the user does not want (decision 1).

### Spike 4: the catalog's `provider` field

`catalogs.json` has 695 sessions, and 677 of them have `provider`. `upsertSnapshotEntry` (`session-supervisor.ts`) writes a full entry without `provider`, and `upsertSession` replaces the entry. So every live save drops the provider. Only the startup scan (`syncWorkspaceNow` -> `lastModelProvider`) puts it back. The 18 entries without one include the running threads. The live record already knows the model: `record.config.provider` (from `deriveSessionConfig`). `areSessionEntriesEqual` already compares `provider`.

### Spike 5: git cost of the worktree refresh (`git.mjs`)

`git rev-parse --show-toplevel` and `--git-common-dir` in all 191 folders (what `inspectWorkspace` runs): 1,332 ms. `git worktree list --porcelain` in the 6 project folders: 155 ms. `isAppWorktreePath` is a path check and runs no git. The inspection result (`isMainCheckout`) only sorts owner folders, and app worktrees are never owners. The app runs this refresh at launch, after the startup scan, and on every workspace select (`selectWorkspace` passes `refreshWorktrees: true`).

### Spike 6: the lag probe counts driver calls

`this.driver` is wrapped with `tagMethodsWhenProbed(new RuntimeDriver(...), "driver:")` (`app-store.ts`), so every `RuntimeDriver` method call is a `driver:<method>` section in the main summary. The existing lag-probe scenario "IPC, driver, catalog and state work is timed" already asserts `driver:createSession` this way. With `PI_APP_TEST_LAG_PROBE_INTERVAL_MS=3600000`, the one main summary is written at quit and covers the whole run (`lag-probe.spec.ts`, `ONE_SUMMARY_ENV`). The old code calls `driver:syncWorkspace` once per catalog workspace right after `initialize` resolves, and once more when the user opens a workspace. So a run that quits after the user opens one workspace counts 42 calls on the old code and 0 on the new code.

### Expected result on the user's data

Window from the catalog as today. Then: runtime process start, and about 1 s for one snapshot. No session file is read at launch, on open or on focus. The selected project's models should show a few seconds after launch instead of 45 to 55 s. Main holds one 367 KB snapshot instead of about 70 MB. Git work per refresh drops from about 1.5 s to about 0.2 s.

## Goals / Non-Goals

**Goals:** launch cost depends on the selected workspace, not on the catalog size. The saved catalog is the thread list. A workspace loads its runtime when it is first shown. Behaviour the user relies on stays: the sidebar thread lists, running and unread marks, model marks, per-repo model settings.

**Non-goals:** threads made outside pi-gui. Worktree and branch cleanup when a task ends (TASK-29). The startup prune `reconcileWorktrees`. Dropping loaded runtimes again (eviction). A new lag probe milestone for "models shown". Speeding up the snapshot itself.

## Decisions

### 1. The catalog is the thread list; scans stay only where pi-gui adds a folder

`driver.syncWorkspace` stays for three callers, where pi-gui adds a folder:

- Folders given at launch (`initialWorkspacePaths`: command-line folders and tests). `initializeInternal` adds a folder to `startupSyncTargets` only when it is one of these. It still reports every unavailable catalog folder, as today. In a normal launch the list is empty, `startStartupSync` returns at once, and no background sync or refresh runs. These folders are scanned even when the catalog already knows them, because many core tests seed session files and relaunch with the same folders.
- `addWorkspace` for a folder that is not in the catalog yet. It matches known folders by real path, so a symlink to a known folder is not scanned (review fix round 1).
- Worktree creation (`app-store-worktree.ts`), which registers a brand-new, empty folder.

Deleted:

- `selectWorkspace` and `addWorkspace` for a known folder call `store.refreshState(...)` directly. The `syncWorkspace` helper in `app-store-workspace.ts` goes.
- `syncCurrentWorkspace`: the owner function, its contract entry, preload entry, IPC handler and owner type entry.
- `reconcileWorkspaceFromDisk` no longer calls `driver.reconcileWorkspace`. The driver's `reconcileWorkspace` goes from `SessionSupervisor`, `PiSdkDriver`, `WORKSPACE_METHODS` and `RuntimeDriver`, with its two tests in `catalog-integration.test.mts`. `touchWorkspaceNow` stays: `touchWorkspace` uses it.

Kept inside `syncWorkspaceNow`, because the remaining callers need them:

- `lastModelProvider`: a folder given at launch or newly added has session files that the catalog does not know, and the sidebar-model-mark spec needs their marks at launch ("Marks at launch").
- The preserved-entries merge: a rescan of a known folder given at launch must not drop catalog threads whose files live outside pi's default session folder.

`startupSelection` (select the saved thread once the scan lists it) stays. It serves folders given at launch.

### 2. One way to load a runtime: `ensureRuntimeLoaded` on first show

- `refreshStateNow` keeps loading the selected workspace's runtime and loses the `secondaryWorkspacesToLoad` block.
- Thread hydration (`hydrateSelectedSessionAfterSelection`) already loads its workspace's runtime. No change.
- `addWorkspace` loses its first-folder preload (`hadNoWorkspaces` -> `refreshRuntime` -> `setRuntimeSnapshot`). Its `refreshState` selects the new folder and loads that runtime. The `setRuntimeSnapshot` and `refreshRuntime` host methods of the workspace owner go with it. Side effect: that preload used `refreshRuntime`, which also repairs enabled-model patterns that select no available model (`autoEnableModelsForAuthenticatedProviders`). Opening a first folder no longer runs that repair. It still runs on any runtime refresh, sign-in or API key change.
- New main method `loadWorkspaceRuntime(workspaceId): Promise<void>`. It calls `ensureRuntimeLoaded`. If a runtime was added, it publishes `runtimeByWorkspace` with `serializeRuntimeStateForCurrentWorkspaces()`, as hydration does. It awaits the serialization first and then sets only that field on the current state, so a change made while it waits is kept (review fix round 1). It returns `void` and not the state, so the renderer's action-helper guard (`renderer-ipc` spec) does not apply: this is an automatic read, not a user action. The new state reaches windows through the normal push. This follows `getMcpStatus` and `refreshMcpStatus`.
- One effect in `App.tsx`. `App` already holds the active view, `settingsWorkspaceId`, `skillsWorkspaceId`, `extensionsWorkspaceId` and the New thread controller's `workspace`. The effect picks the project the active screen shows and calls `window.piApp.loadWorkspaceRuntime` when the snapshot has no runtime for it. The threads view is not in the effect: a selected thread loads its runtime through hydration, a selected workspace through `refreshStateNow`, and in a normal launch the window's first focus runs `refreshState`, which loads the selected runtime.

Alternative considered: preload only the 6 projects, because the pickers list only projects. It still loads workspaces nobody looks at and fails the acceptance criterion. Not chosen.

### 3. Global changes refresh loaded runtimes only

`refreshRuntimeForAllWorkspaces` refreshes `runtime.workspace` for each loaded runtime instead of every workspace in the state. The runtime process creates a context only when main asks for a workspace. Main asks only for loaded runtimes, plus `getGlobalModelSettings` for the selected workspace, which is loaded too. So no stale context is left behind. A workspace loaded later builds a fresh context that reads the new settings. A first load that is in flight when the change lands may have read the old settings: the fan-out raises a counter (`runtimeGeneration`), and a load that sees the counter moved refreshes its runtime before storing it (review fix round 1).

### 4. Live saves keep `provider`

`upsertSnapshotEntry` adds `provider: snapshot.config.provider` when the config has one. Nothing re-reads session files for known threads any more, so without this every live save would turn the thread's mark generic.

### 5. Worktree refresh inspects owner folders only

`syncAndListWorktrees` first computes `isAppWorktreePath` for every folder (path check only). It calls `inspectWorkspace` only for the others. The background refresh after the startup sync keeps `refreshWorktrees: true`: it now runs only when folders are given at launch, and those may own worktrees.

### 6. Focus keeps the settings check and the transcript reload

`reconcileWorkspaceFromDisk` loses only the `driver.reconcileWorkspace` call. It keeps `reloadSettingsIfChangedOnFocus`, `refreshState({ persistState: false })` and `reloadSelectedTranscriptIfChangedOnFocus`, as today. The refresh stays unconditional on purpose: it is what loads the selected runtime in a normal launch when nothing else did, and keeping it avoids a behaviour change nobody asked for.

### Left in place, on purpose

- The selected thread's transcript reload on focus, its file stat baseline (`selectedTranscriptFileStats`), and the driver's disk tail in `getTranscript` (`shouldTailFromDisk`). They exist for outside writers too, but they are not on the launch path and cost one `stat` per focus. Four approved scenarios in the `mcp-sign-in` capability ("The card survives a transcript reload", "an open card stays after the last transcript item", "a resolved card stays where it was resolved", and the history helper of "show card scrolls the card into view") add transcript lines after an open MCP card by writing the session file and focusing the window. An open card blocks the composer, so there is no in-app way to add those lines. Deleting these paths means rewriting that capability's tests. That is a separate change.
- `driver.getSessionFilePath`: its only production reader is that transcript reload.

## Review bar

The scenario checks prove:

- On the real Electron app, launch publishes the selected workspace's runtime and no other. Launch, opening a workspace, adding a known folder again and focusing the window run no session sync (lag probe counts of `driver:syncWorkspace` and `driver:reconcileWorkspace`).
- Opening a workspace, a thread selected in another workspace, and the Settings, Skills, Extensions and New thread pickers each load that project's own runtime. The thread and Skills checks include the checkout's own skills.
- A custom endpoint added while a project is not loaded shows in that project when it opens. Removing it reaches loaded projects.
- A live save keeps the thread's provider in the catalog.
- The worktree refresh runs git only for the project folder.

They leave out (accepted risks):

- Timing and memory. No check asserts seconds or megabytes. The spike numbers above are the evidence.
- Settings in app-global model mode. Its project comes from where Settings was opened; the scenario drives Settings through the per-repo workspace picker. The same effect branch serves both.
- Real OS focus. The scenario focuses the window through the test hook that real focus events call (`windowOwner.activate`).
- Accepted behaviour change: threads made outside pi-gui (by the pi CLI or any other tool) are not discovered, at launch, on open or on focus. A folder given at launch or newly added is still scanned once.
- Accepted behaviour change: a thread whose session file was deleted outside pi-gui stays in the sidebar.
- Accepted behaviour change: opening a first folder no longer runs the enabled-model repair (decision 2).
- Catalog entries that lost `provider` before this change keep the generic mark until the thread runs once.
- Linux and Windows. The checks run in the core lane on macOS.
- The existing suites listed in `tasks.md` are regression runs. They are not new scenarios.

## Risks / Trade-offs

- [Existing e2e tests seed session files after launch and expect the app to find them on open or focus] -> Known: `external-change-sync.spec.ts` ("surfaces a CLI-created session on window focus") and `question-card-reply.spec.ts` (the focus test). Both test the deleted behaviour and are deleted. Task 7 runs the wider suites. A test that seeds after launch is changed to seed before launch with the folder given at launch. A test of discovery itself is deleted.
- [Existing e2e tests assume every runtime is preloaded] -> `custom-endpoints.spec.ts` polls another workspace's runtime without opening it. Task 5 rewrites that part.
- [Two loads of the same runtime at once, from hydration and a refresh] -> This exists today, costs one extra snapshot of about 350 ms, and is left as is.

## Size

6 scenarios and one removed requirement. No split is needed.

Rough production code change: about 33 lines added and 98 removed, so about 65 fewer lines.

- Removed: the secondary preload block (about 20), the `syncWorkspace` helper and `syncCurrentWorkspace` across owner, contract, preload and IPC (about 39), the driver's `reconcileWorkspace` across supervisor, driver, protocol and `RuntimeDriver` (about 21), the first-folder preload with its host methods (about 12), the focus rescan call (about 5), the shorter all-workspace refresh (about 4).
- Added: the load request across main, the IPC contract, preload and handler (about 19), the `App.tsx` effect (about 10), the startup target condition, the worktree inspection guard and the provider line (about 4).

Tests: about +200, about -110 (the deleted discovery and reconcile tests).
