## Why

The app does not know which pull requests belong to a piece of work. Only the lifecycle plugin looks at pull requests, and only at the one opened from the task branch, at gate time. The user wants the app itself to know, with very high confidence in everyday use, every pull request of a task and the state of each one: none yet, one open, one merged, several open, or a mix. Later features need this data: a sidebar indicator, the floating task summary (backlog TASK-244.1), and possibly lifecycle rules. This change only makes the data available. It shows nothing.

## What Changes

- The app tracks the pull requests of every lifecycle task. A lifecycle task is a linked git worktree that has `.pi/task/state.json`.
- Two sources are combined for each task:
  - pull requests whose head is the task's branch, found with `gh pr list --head <branch> --state all`;
  - pull request URLs printed by a `gh pr create` command that any thread of the task ran.
- Each pull request keeps its own state: open, draft, merged or closed. The app adds no meaning on top: no "replaced", no "abandoned", no special rule for closed pull requests.
- The app reports `unknown` unless it is sure. It reports "no pull request" only when the task is tracked, every lookup succeeded, and none was found. A failed or missing lookup never becomes "no pull request".
- The app saves what it knows, so the list is known at launch. It refreshes it with `gh` at launch, when a pull request is created, after a thread of the task finishes a run, and every 10 minutes. Merged pull requests are not looked up again. At most two lookups run at the same time.
- Every thread's record in the state the renderer already receives gets an optional `pullRequests` list: absent means unknown, empty means none.
- Out of scope: any UI (sidebar, floating task summary, chat header), tracking threads outside lifecycle tasks, and any change to lifecycle gates or thread titles. The design keeps the store and sources usable for non-lifecycle threads later without a redesign.

## Capabilities

### New Capabilities

- `task-pull-requests`: which threads are tracked, how their pull requests are found and refreshed, when the app may say "unknown" or "no pull request", and how the result reaches the renderer's state.

### Modified Capabilities

None.

## Impact

- Electron main: a new pull request owner under `apps/desktop/electron/pull-requests/`, wired into `DesktopAppStore`. It runs `gh` and `git` and writes `pull-requests.json` in the app's user data folder.
- Contracts: a new `apps/desktop/contracts/pull-requests.ts`, and `SessionRecord` gets an optional `pullRequests` list in `apps/desktop/contracts/desktop-state.ts`.
- No renderer component or style changes. No change to `pi-sdk-driver`, preload, IPC channels, the runtime process, or the lifecycle plugin.
- New runtime dependency on the `gh` CLI being installed and signed in. Without it, every task stays `unknown`.
