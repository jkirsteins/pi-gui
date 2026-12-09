## Why

Today the only way to rebuild pi-gui, start a dev server or run any other fixed command without typing it into a terminal is to ask an agent thread. That spends an expensive model turn on work that needs no judgement. The user wants deterministic actions in the UI: pick a script, run it, see that it runs, read its output, and stop it. Both one-shot runs (a build) and long-running runs (a dev server) must work. Backlog task TASK-283 holds the user's decisions of 2026-12-09. This change is a strict MVP of it.

## What Changes

- A Run button in the sidebar header row of each project, left of `+`, shown on hover or focus like `+` and `...`. Its menu lists the project folder's scripts: root `package.json` scripts, the scripts of each pnpm workspace package, and root `Makefile` targets. The menu has a header with the folder and branch, a search field, and the sections Running, Pinned and All scripts. Pins are saved in pi-gui's user data, never in the project folder.
- Root scripts run with pnpm when the folder uses pnpm (the `packageManager` field or `pnpm-lock.yaml`), else with npm. Workspace package scripts run with `pnpm --filter`.
- Choosing a script starts a script run in the project folder. pi-gui runs no git command for it. The branch label is read from the `HEAD` file of the nearest `.git` at or above the folder.
- A script that is already running in the project shows Stop and Show in the menu instead of Run.
- A script run is a new kind of sidebar row, under its project and sorted with the threads. It shows the script name, the branch label, a state mark (running, succeeded, failed, stopped), and the elapsed time or the age. Its hover action is Stop while running and Archive once ended.
- Selecting a run row opens a run view in the main area. Its header shows the script, the command, the state, the start time, the duration, the exit code or signal, and Stop. Its body shows the output with colours in a read-only terminal view. The run view is not restored as the open view after a restart.
- Stop, from the menu, the row or the view, sends SIGTERM to the run's whole process group, then SIGKILL after 5 seconds.
- Runs get the integrated terminal's login-shell environment, and stdin is closed.
- Runs are owned by Electron main. They survive window close and runtime restarts or crashes. Quitting with active runs asks first, then stops them.
- A run that ends by itself sends a desktop notification with its result.
- Run records and output logs are saved in user data with bounded size, so finished runs keep their output and result after a restart.

Out of scope, moved to backlog TASK-288: an owning thread on the run record and starting runs in other folders; a view type stored on the run and a choice of output views; a progress bar estimated from earlier runs; the run view buttons Open (local address), Copy output, Open folder and Jump to end; Run again; keeping the Run button visible with a spinner and a count of active runs; yarn and bun, and the `workspaces` field of `package.json`; selecting the run by clicking its notification.

Also out of scope: worktree runs (TASK-284), agent-started runs (TASK-250), scripts in subfolders that are not workspace packages, hand-defined actions, any git operation before a run, stdin, port management, other script sources and command palette entries.

## Capabilities

### New Capabilities

- `project-runs`: discovering a project folder's scripts, starting and stopping script runs, showing them as sidebar rows and in a run view, notifying when they end, keeping them across window close, runtime crashes and restarts, and asking before quit stops them.

### Modified Capabilities

None. The existing requirement "A finished run sends no notification" in `desktop-notifications` is about a thread's agent run. A script run belongs to no thread, so the two do not conflict.

## Impact

- Contracts: new `apps/desktop/contracts/project-runs.ts`. `DesktopAppState` gets `scriptRuns`, `selectedRunId` and the view `"run"`. `PiDesktopApi` and `desktopIpc` get the run requests and the output event.
- Electron main: a new owner under `apps/desktop/electron/project-runs/`, wired into `DesktopAppStore`, `register-desktop-ipc.ts`, `preload.ts`, `WindowOwner`, the `before-quit` handler in `main.ts` and `NotificationManager`. `terminal-service.ts` exports its shell and environment helpers.
- New saved data in user data: `runs.json` and `runs/<run id>.log`. The state-owner guard gets the new file. `ui-state.json` does not change format.
- Renderer: the Run menu, run rows and the run view under `apps/desktop/src/features/project-runs/`, plus changes to `sidebar.tsx`, `thread-groups.ts`, `app-shell-utils.ts` and `App.tsx`.
- Tests: two new unit specs and one new core spec.
- No change to `pi-sdk-driver`, the runtime processes, the catalog or the lifecycle plugin.
