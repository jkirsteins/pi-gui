## Why

After launch, pi-gui takes 45 to 55 seconds to show the selected project's models. Until then the composer says "Starting pi...". The user's catalog holds 192 workspaces: 6 projects and about 186 task worktrees. Startup work grows with that number, not with what the user looks at.

Two startup passes do the damage (numbers in `design.md`):

- The app scans the pi session files of every workspace in the catalog. That means 695 files and 540 MB, read twice, which takes about 11 seconds and grows the runtime process to more than 2 GB. The scan exists to find threads made outside pi-gui, such as by the pi CLI. The user does not want those threads at all. On today's data the scan changes no thread list anyway: the saved catalog already matches the files on disk.
- The app loads a runtime snapshot for every workspace before it publishes the selected project's models. Each snapshot takes about 350 ms and holds about 367 KB of JSON (1,682 models). For 191 workspaces that is about 67 seconds and about 70 MB of state. Main keeps that state, diffs it on every push and sends it to every window.

The renderer only shows the runtime of the workspace on screen. So nearly all of this work is thrown away. The user asked us to stop loading what is not needed, not to reorder it.

## What Changes

- The saved catalog is the thread list. **BREAKING (behaviour):** threads made outside pi-gui are no longer discovered: not at launch, not when a workspace is opened, not on window focus. The app reads session files only for folders given at launch and folders newly added to the app.
- No session files are read to find threads at launch, when a workspace is selected, when a folder the app already knows is added again, or when the window is focused. Window focus keeps its other work, as today: it picks up settings files edited by hand, refreshes the app state, and reloads the selected thread's transcript when its file changed.
- Launch loads the runtime snapshot of the selected workspace only. The startup pre-pass that loads every other workspace's snapshot is deleted.
- A runtime snapshot loads when its workspace is first shown: when a thread or workspace is selected (already true today), or when the Settings, Skills, Extensions or New thread screen shows a project. One new request asks main for that project's runtime.
- A change that affects every workspace's runtime refreshes only the runtimes that are loaded. Other workspaces pick the change up when they load. All such changes (custom endpoints, pi add-on switches) go through one refresh path.
- When the app saves a running thread to the catalog, it saves the thread's model provider too. Today it drops the provider, and only the rescans put it back. The sidebar's model marks depend on it.
- The worktree refresh runs git only in folders that can own worktrees. Task worktrees are skipped. This cuts the git inspection from 192 folders to 6.

## Capabilities

### New Capabilities

- `startup-loading`: what the app loads at launch, where the thread list comes from, and when it loads a workspace's runtime snapshot.

### Modified Capabilities

- `runtime-processes`: the requirement "A workspace sync keeps each thread's status" is removed. Its only trigger was the focus sync, which this change deletes.

## Impact

- `apps/desktop/electron/application/app-store.ts`: startup sync targets, `refreshStateNow`, the focus reconcile, `refreshRuntimeForAllWorkspaces`, a new `loadWorkspaceRuntime` method.
- `apps/desktop/electron/workspace/app-store-workspace.ts`: `selectWorkspace` and `addWorkspace` stop syncing known folders. The `syncWorkspace` helper and `syncCurrentWorkspace` are deleted. So is the extra runtime preload in `addWorkspace` for the first folder: `addWorkspace` selects the folder, and its refresh loads the selected runtime anyway (`design.md`, decision 2, notes one side effect).
- `apps/desktop/electron/workspace/app-store-worktree.ts`: `syncAndListWorktrees`.
- `packages/pi-sdk-driver`: `upsertSnapshotEntry` keeps the provider. `reconcileWorkspace`, which only the focus rescan called, is deleted with its protocol entry and pass-throughs.
- The IPC contract, preload and handler: `loadWorkspaceRuntime` is added. `syncCurrentWorkspace`, which no renderer code calls, is deleted. One effect in `apps/desktop/src/app/App.tsx`.
- Tests that rely on discovering outside session files after launch are deleted or changed: `external-change-sync.spec.ts` ("surfaces a CLI-created session on window focus"), `question-card-reply.spec.ts` (the focus test), two reconcile tests in `catalog-integration.test.mts`. `custom-endpoints.spec.ts` assumed preloading.
- Out of scope: worktree and branch cleanup when a task ends (TASK-29), the startup prune `reconcileWorktrees`.
