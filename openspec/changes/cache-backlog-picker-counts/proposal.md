## Why

Each time the Backlog view's repository picker opens, main runs the Backlog.md CLI twice for every repository to get its task counts. The lag probe (TASK-246) measured `ipc:pi-gui:list-backlog-repositories` blocking Electron main for about 135 ms per call (p95 166 ms, max 221 ms). The archived backlog-viewer design (decision 3) already said these counts are cached until the repository's backlog files change. The code never did it. This is TASK-230, part of epic TASK-281 "pi-gui stays responsive".

## What Changes

- `BacklogOwner` keeps each repository's picker counts (task count, in-progress count) in memory. Later picker opens get them from memory and run no CLI.
- For each cached repository, the owner keeps a recursive `fs.watch` on its `backlog/` or `.backlog/` folder. The first change event drops that repository's counts and closes its watcher. The next picker open reruns the CLI for that repository only.
- A change that lands while the counts are being read means the result is not kept.
- A failed CLI read is not kept, and its watcher is closed. The next open tries again.
- The owner closes a repository's cache watcher when the repository leaves the repository list.
- A repository with a root `backlog.config.yml` is not cached. Its config can point to a different backlog folder, so the watcher could miss changes. It runs the CLI on every open, as before.

The picker UI and what it shows do not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `backlog-viewer`: adds a requirement that picker counts are cached per repository until that repository's backlog files change.

## Impact

- `apps/desktop/electron/platform/backlog/backlog-owner.ts`: count cache and cache watchers, and an optional `watch` in `BacklogOwnerOptions` that tests use to drive a fake watcher or make a folder watch fail.
- New unit test file `apps/desktop/tests/unit/backlog-picker-cache.spec.ts`.
