## Context

`BacklogOwner.listRepositories({ counts: true })` calls `getTasks` for every repository with a backlog. `getTasks` spawns `backlog task list --json` and `backlog config get statuses`. The renderer calls it on every picker open (`openPicker` in `apps/desktop/src/features/backlog/backlog-view.tsx`). Today a watcher exists only for the repository the view shows (`BacklogOwner.watch`, one per subscriber window). The picker covers all repositories, so that watcher cannot invalidate counts for the others.

## Goals / Non-Goals

**Goals:**

- A second picker open with no backlog file changes runs no CLI.
- A change under one repository's `backlog/` or `.backlog/` folder makes the next open reread that repository only.
- Failed reads are retried on the next open.
- Watchers the cache opens are closed when their repository is removed.
- A change during a count read leads to a reread on the next open.
- A repository with a root `backlog.config.yml` is never cached (decision 6).

**Non-Goals:**

- Caching the main task list or task detail. The view already refreshes those through its own watcher.
- Changing the picker UI.
- Making `hasBacklogConfig` or `watch` asynchronous (see decision 4).
- A `dispose()` or quit wiring in main. Quitting ends the Electron process, and the OS then releases every `fs.watch` handle. The existing subscriber watchers already rely on this. A quit hook cannot be checked by an automated test without starting the app.

## Decisions

1. **Invalidate with one recursive `fs.watch` per cached repository, owned by the cache.** When the owner starts a count read for a repository, it first opens a recursive watch on each of the repository's `backlog/` and `.backlog/` folders that exist. The first event from any of them closes those watches and deletes the cache entry. No debounce is needed: deleting an entry is idempotent, and the next read happens only on the next picker open.
   Alternative rejected: an async change fingerprint checked on each open (walk the backlog folders and hash names and mtimes). It costs a directory walk over every task file of every repository on every open, and it still runs work on main per open. The watcher costs nothing until a file changes. The number of repositories is small (registered primary workspaces). On macOS each watched folder costs one FSEvents handle.
2. **Start the watch before the read, and keep a result only if its entry is still current.** The entry is created with its watchers before the CLI runs. If a change event arrives while the read runs, the entry is deleted, so the finished result is returned to that caller but not kept. This makes a change after the read started always lead to a reread.
3. **Failed reads are not kept.** When `getTasks` returns `ok: false`, the owner closes the entry's watchers and deletes the entry. The picker shows the repository without counts, as today.
4. **Keep `existsSync` in `hasBacklogConfig` and `watch`.** The task note asked to check that the uncached path does no synchronous file reads on main. These calls are `stat` checks, not reads. The spike below measured 60 `existsSync` calls (20 repositories x 3 config paths) at 0.38 ms in total. That is far below the 135 ms the probe measured, which comes from the CLI runs. Making them async adds code and no measurable gain, so this change leaves them.
5. **Removed repositories.** Each `listRepositories` call first closes and deletes cache entries whose repository is no longer in `repositories()`. So a removed repository's watcher closes at the next picker open or the next list call.
6. **Repositories with a root `backlog.config.yml` are not cached.** Backlog.md 1.57.4 `backlog init --config-location root` writes `backlog_directory` into the root config, and that value may be `backlog`, `.backlog` or a custom path. Watching `backlog/` and `.backlog/` can then miss the active folder. These repositories read the CLI on every open, as before this change. Parsing the config to find the folder was rejected: more code for a rare setup. (Added in review fix round 1.)

## Spikes

Run in `/tmp/spike-230`, outside the worktree, with system Node 26.4.0 and with Electron 37.10.3 as Node (`ELECTRON_RUN_AS_NODE=1`, Node 22.21.1), on macOS.

- **Recursive `fs.watch` on macOS.** A watch on `backlog/` fired for: editing `backlog/tasks/a.md` (first event after 3 to 11 ms), creating `backlog/tasks/b.md` (11 to 12 ms), creating a new folder `backlog/archive/tasks/` with a file in it (9 to 12 ms, three events), and deleting a file (5 to 6 ms). Result: one recursive watch per folder sees every change the cache cares about, including new subfolders, within about 12 ms.
- **`existsSync` cost.** 60 calls took 0.38 ms in both runtimes. Result: not worth making async (decision 4).
- **Observing open watchers in a test.** `process.getActiveResourcesInfo()` lists one `FSEventWrap` per open `fs.watch` handle. After `close()`, the count drops back after the event loop turns (it is still counted in the same tick, and gone after a 50 ms timer). Result: the leak scenarios can poll this count against a baseline, with no test-only hooks in the owner.
- **Recursive watch on Linux (pull request CI runs on ubuntu).** Node 22's Linux recursive watch (`internal/fs/recursive_watch`) opens one plain `fs.watch` per file and folder under the root. In a `node:22-slim` container, a root with `tasks/a.md` gave 3 handles. After closing, adding `tasks/b.md` and watching again, it gave 4. Closing brought the count back to 0. On macOS the same steps gave 1, 0, 1 and 0. Result: the tests compare closed state to the baseline exactly, but after a reread that adds a file they expect at least the cached-state count, not exactly it.

## Risks / Trade-offs

- [A change lands between FSEvents delivery and the next open] -> Events arrive within about 12 ms. A picker open in that window can show the old counts once. The view's own watcher and the next open correct it.
- [Linux recursive `fs.watch` opens one handle per file and folder, and scans with sync `readdirSync`/`statSync` when it starts] -> The shipped app is macOS, where one FSEvents handle covers the folder. On Linux the cost is one scan per cache fill, not per picker open. The unit tests also run on Linux CI and allow for the extra handles (see the spike).
- [A removed repository's watcher stays open until the next list call] -> Bounded to one or two handles per removed repository, and released when the process exits at the latest.
