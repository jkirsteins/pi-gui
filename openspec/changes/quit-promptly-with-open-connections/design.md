# Design

## Context

Backlog TASK-62 reports slow quits (9 to 23 s, sometimes over the harness's 30 s limit) in specs that close the app while a scripted OpenAI-compatible provider server still holds a keep-alive connection. `auto-title-fallback.spec.ts` works around it by closing the servers first. The note on TASK-62 also reports the same hang with no provider connection, under heavy load: the logs reach `will-quit`, then only the GPU and NetworkService helpers stay alive.

Quit today:

1. `before-quit` in `apps/desktop/electron/main.ts` flushes drafts, pi-gui state and extension views, and stops the runtime utility processes (`shutdownRuntimes`, 3 s budget, then SIGKILL). The whole flush is raced against a 5 s deadline.
2. `app.quit()` runs again, `will-quit` fires, Node's `exit` event fires, and Electron hands over to Chromium's shutdown.
3. The harness (`tests/helpers/electron-app.ts`) waits for the process to exit: 30 s up to `will-quit`, then 90 s more for Electron's teardown.

## Spikes

All spikes ran from `/tmp/task62-spike` (Playwright config and specs outside the worktree, importing the worktree's test helpers). The old-code spikes ran in a throwaway worktree `/tmp/task62-old`. Host: macOS 27, 10 cores. Other agents also loaded the machine, so the load average is given for each run.

| #   | Code                                                                                                            | What ran                                                                                               | Result                                                                                                                                                                                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | current (`2ba148fb`)                                                                                            | One thread with a scripted provider, `lsof` on the server port, then close the app first               | Quit took 113 ms. The app holds two keep-alive connections: one from the main process (the title request) and one from the runtime utility process.                                                                                                                  |
| S2  | current                                                                                                         | `auto-title-fallback.spec.ts`, app closed before the servers, 12 runs, 1 worker (load about 30)        | Quit took 96 to 133 ms in every run.                                                                                                                                                                                                                                 |
| S3  | current                                                                                                         | Both close orders in the same run, 8 workers, 16 runs each (load about 95)                             | App first: 2.6 to 7.9 s. Servers first: 2.7 to 6.9 s. No difference.                                                                                                                                                                                                 |
| S4  | `0e63c1c8` (last `jk` commit before runtimes moved to utility processes, so pi's fetch ran in main)             | Same as S3                                                                                             | App first: 1.1 to 9.9 s. Servers first: 0.4 to 10.1 s. No difference.                                                                                                                                                                                                |
| S5  | current                                                                                                         | Marks for `before-quit`, `will-quit`, Node `exit` and OS exit; 8 workers, 16 runs                      | `before-quit` to `will-quit` took at most 285 ms in every run. Node `exit` fired at `will-quit`. OS exit came up to 14.7 s after `will-quit`.                                                                                                                        |
| S6  | current                                                                                                         | `ps` 1 s after `will-quit` and `sample` of the main process; 10 workers, 30 runs                       | Left alive: main (state R), often with the GPU process and the NetworkService. In several slow runs main was alone and still took 10 to 12 s. Sampled thread-pool workers were in `fsync`, `pwrite` and `unlink`; the main thread waited in a `usleep` loop.         |
| S7  | current                                                                                                         | After exit, list user data files modified after `will-quit`; 16 workers, 2 x 32 runs (load 145 to 172) | Quits took 4.5 to 64.5 s. In every slow run the last file written was `DIPS` / `DIPS-wal`, up to 64 s after `will-quit`. `Local Storage` and `Session Storage` were written within about 50 ms of `will-quit`. `Network Persistent State` came up to 6.5 s after it. |
| S8  | current plus `app.commandLine.appendSwitch("disable-features", "DIPS")` behind an env flag, alternating per run | 16 workers, 2 x 32 runs                                                                                | Run 1: DIPS off 0.8 to 8.9 s (median 3.9 s), DIPS on 2.7 to 21.9 s (median 9.7 s). Run 2: DIPS off 0.18 to 1.4 s, DIPS on 0.10 to 6.7 s. With DIPS off no `DIPS` file existed. The slowest DIPS-off runs ended on `Network Persistent State`. All 64 tests passed.   |
| S9  | current, and S8's build                                                                                         | Open the window and quit, no thread                                                                    | Current code creates `DIPS` in the user data folder. With the switch it creates none.                                                                                                                                                                                |

## Root cause

The open provider connection does not slow quit. S3 and S4 ran both close orders under the same load, on today's code and on the code from when TASK-62 was filed, and found no difference. The earlier evidence compared runs at different times, so it measured changing machine load, not the connection. This fits how quit works: Electron does not wait for open Node sockets, and the runtime processes exit through `process.exit(0)` or SIGKILL.

pi-gui's own quit work is fast. S5 shows that `before-quit` to `will-quit` takes at most 285 ms, including the state flush and the runtime shutdown.

All of the delay is Chromium's shutdown after `will-quit`. Its largest part is writing the bounce-tracking database `DIPS`, an SQLite file with a write-ahead log, which Chromium writes last (S7). Under disk and CPU load that write took up to 64 s. That matches the "only GPU and NetworkService left after `will-quit`" hang in the TASK-62 notes, and the 32 to 66 s teardowns in the commit that added the harness's 90 s grace.

## Decisions

### Switch off Chromium's `DIPS` feature

Main appends `DIPS` to the `disable-features` switch at module load, before the app is ready. If a `disable-features` value is already set, main keeps it and adds `DIPS` after a comma.

- Chromium then never creates or writes the database (S8, S9). Quit no longer waits for it.
- `DIPS` is the feature name in Electron 37.10.3 (`strings` on the Electron Framework binary lists `DIPS` and `DIPSTtl`).
- `DIPS` serves bounce-tracking mitigation, which clears state of sites that track users through redirects, and only acts when third-party cookies are blocked. pi-gui shows its own local UI and does not block third-party cookies. Nothing a user sees changes.
- The scenario "A fresh profile has no DIPS database after quit" fails today and passes with the switch. If an Electron upgrade renames the feature, that test fails and shows it.

### No forced-exit backstop

The brief allows a bounded backstop after the state flush. It is not added:

- After `will-quit` Node has already emitted `exit`, so pi-gui code can no longer run in main. A backstop would need a separate watchdog process that kills main.
- Chromium writes `Local Storage` after `will-quit` (S7). pi-gui keeps renderer settings there: theme, pane widths, backlog view settings, the thread switcher order. A kill at a fixed time could lose or corrupt them on a loaded machine. That would skip a persistence flush, which the brief forbids.
- With `DIPS` off, the remaining tail is `Network Persistent State`, Chromium's cache of HTTP server properties, written by the NetworkService. It holds no pi-gui data and has no clean switch. It stays.

### No change to the harness or the quit flush

The harness keeps its 30 s limit up to `will-quit` and its 90 s grace after it. `QUIT_FLUSH_TIMEOUT_MS` and `RUNTIME_QUIT_BUDGET_MS` stay. Nothing in pi-gui's flush was slow.

### Tests

- New spec `apps/desktop/tests/core/app-quit.spec.ts` with two tests, one per scenario.
- "quitting with an open provider connection exits within 5 s" proves the acceptance criterion directly: it checks that the scripted server has an open connection from the app, closes the app first, and requires exit within 5 s. It runs with `--repeat-each 8` on the default worker count. At normal load it passes on today's code too (S2), because the slowness needs heavy load. It guards against a future cause, such as a quit flush that waits on a provider request.
- "quitting leaves no DIPS bounce-tracking database" is the test that fails before the fix and does not depend on machine load.
- The scripted server gets `openConnectionCount()`, so the first test can prove its precondition.
- `auto-title-fallback.spec.ts` closes the app before its servers again. The workaround's reason (open connections hold up quit) is refuted by S3 and S4.

## Risks

- The 5 s bound can fail when many apps quit at once on a saturated machine. S8 run 1 shows DIPS-off quits up to 8.9 s with 16 apps quitting at load about 150. The spec runs at the default worker count (1 on macOS, 3 on local Linux, 2 per shard in CI), where quits took under 0.2 s (S2).
- A user profile from an older version keeps its `DIPS` file. Chromium no longer opens it. It is a few KB and harmless.
