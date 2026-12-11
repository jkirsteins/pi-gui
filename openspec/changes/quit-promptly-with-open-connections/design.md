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
- Both tests require a normal quit: the app emitted `will-quit`, the exit code is 0 and there is no exit signal. Without this, a process killed with SIGKILL passed both tests (review of PR #85). The `will-quit` check is needed as well as the exit code: a `process.exit(0)` before `will-quit` exits with code 0 (designer spike in `/tmp/task62-r1`).
- "quitting with an open provider connection exits within 5 s" proves the acceptance criterion directly: it starts its thread from the New thread surface, checks that the scripted server has an open connection from the app, closes the app first, and requires a normal quit within 5 s. It runs with `--repeat-each 8` on the default worker count. At normal load it passes on today's code too (S2), because the slowness needs heavy load. It guards against a future cause, such as a quit flush that waits on a provider request.
- "quitting leaves no DIPS bounce-tracking database" is the test that fails before the fix and does not depend on machine load.
- The scripted server gets `openConnectionCount()`, so the first test can prove its precondition.
- `auto-title-fallback.spec.ts` closes the app before its servers again. The workaround's reason (open connections hold up quit) is refuted by S3 and S4.

## Risks

- The 5 s bound can fail when many apps quit at once on a saturated machine. S8 run 1 shows DIPS-off quits up to 8.9 s with 16 apps quitting at load about 150. The spec runs at the default worker count (1 on macOS, 3 on local Linux, 2 per shard in CI), where quits took under 0.2 s (S2).
- A user profile from an older version keeps its `DIPS` file. Chromium no longer opens it. It is a few KB and harmless.

## Review fix round 1: the New thread start shows its progress

### Why

Review fix round 1 moved `app-quit.spec.ts` from `startThreadViaIpc` to `startThreadFromSurface`. In the designer's spikes, that helper failed 2 times in 40 runs. Each time, Playwright accepted the click on Start thread, but 15 s later the composer had not appeared. The prompt was still in place, no error showed, and the model chip had loaded. The user chose to fix this in TASK-62.

### Spikes

All spikes ran on a throwaway copy of the branch (`d8b761bd`) with extra logging:

- every early return in the renderer's `startThread` (`use-new-thread-controller.tsx`);
- in main, when the `startThread` IPC arrives, when its window queue lets it run, and when it is done;
- every window state action that waits or runs over 1 s;
- the spawn and ready time of every runtime process;
- a 5 ms DOM probe of the Start thread button (enabled or disabled), the prompt, the model chip and the composer, plus every pointerdown and click.

| #   | What ran                                                                                                                                 | Result                                                                                                                                                                                                                  |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T1  | 40 starts, 6 workers                                                                                                                     | 0 lost. All opened within 2.5 s.                                                                                                                                                                                        |
| T2  | 2 x 48 starts, 12 workers (load about 150)                                                                                               | 0 lost. All opened within 3.8 s.                                                                                                                                                                                        |
| T3  | 20 starts, 10 workers                                                                                                                    | 0 lost. All opened within 2.7 s.                                                                                                                                                                                        |
| T4  | 40 starts, 1 worker, with 14 CPU burners and 3 `dd ... conv=fsync` writers                                                               | 0 lost. All opened within 2.9 s.                                                                                                                                                                                        |
| T5  | 40 starts, 4 workers, with the DOM probe                                                                                                 | The button never turned disabled after the prompt was filled. Every click reached the button and called `startThread`.                                                                                                  |
| T6  | Every runtime held at `PI_APP_TEST_RUNTIME_START_GATE`, click while the surface shows "Starting pi...", gate released 4 s later (3 runs) | The click is not lost. Main holds the start until pi is ready, then the thread opens. Until then the button stays enabled, has no `aria-busy`, and the prompt stays. Nothing on the surface shows the start is pending. |

A normal start: main receives the IPC at once (queue wait 2 ms), spawns a new family runtime process (ready after about 0.5 s), and is done in about 0.65 s. The 0.9 s, 1.9 s and 2.9 s steps in the measured times come from Playwright's `toBeVisible` polling (0, 100, 250, 500, 1000 ms), not from the app.

### Ruled out

- **Early returns in `startThread`.** None of them can run while the button is enabled and the prompt has text. The `!rootWorkspaceId` return cannot run, because an effect sets `rootWorkspaceId` as soon as a project exists.
- **A click while pi starts (T6).** Main holds the start and finishes it. Nothing is lost.
- **The button turning disabled between Playwright's enabled check and the click.** This is the only way the DOM drops a click silently. It never happened (T5).

### Likely cause

Both failures came within 3 minutes of each other, and the runs right after them were clean. So the trigger was something on the machine at that time. The failure screenshot matches a start still in progress in main: the renderer clears the prompt only when main answers, and shows nothing until then. The likeliest slow step is spawning the new family runtime process, because the workspace runtime had already loaded the model chip. This could not be proven: the Electron trace has no page snapshots, and the macOS log for that window shows nothing useful.

The product gap this exposes is real and deterministic (T6). A start in progress shows nothing, and a second click or Enter is ignored without a sign. On a slow start this looks exactly like a lost click.

### Fix

- **Use the shared action helper (TASK-204.2).** The start runs through `runStateAction` from `useStateActionRunner`, which `App.tsx` already creates. The helper fits:
  - it gives a pending status per key;
  - a second start of a pending key runs nothing (`skipped`), which replaces the one-off `startingGenerationRef`;
  - the controller reads the pending status with `usePendingKeys`.
- **One key per surface generation.** The key is `new-thread-start:<generation>`. A start still in flight from an earlier surface then neither blocks nor marks the new surface, which is what `startingGenerationRef` did before.
- **The button.** While the key is pending, the Start thread button is disabled, has `aria-busy="true"`, and has the accessible name and title "Starting thread...". It shows the helper's spinner (`action-indicator__spinner`) in place of the arrow icon.
  - The state shows from the click, not after the helper's 150 ms indicator delay. The button changes in place, so there is no flicker to avoid, and the test needs a state it can see at once.
  - The helper's separate `ActionPendingIndicator` is not used: the button itself is the indicator.
- **Errors.** Errors keep today's place, the New thread composer error.
  - A rejected start sets `composerError` and keeps the prompt, as today.
  - A start whose state carries `actionError` keeps the prompt and shows that error in the composer error too. Review fix round 2 corrected this line: it first said such a start clears the surface, as the code before R1.3 did. That broke the requirement that the prompt stays until the thread opens. Main answers a failed start with a state, for example when `git worktree add` fails.
  - In both cases the helper's failed status is dismissed, so no second error shows.
  - One difference: today a rejection also set the snapshot's `lastError`. The helper does not, so the error shows only next to the control, as `action-feedback` asks.
- **The test helper.** This is test infrastructure: how the tests use the new pending state. It is not product behaviour, so no scenario covers it. Tasks R1.3 steps 6 and 8 build and exercise it. After the click, `startThreadFromSurface` waits, with Playwright's default expect timeout, for either the "Starting thread..." button or the composer:
  - If neither appears, it fails with "the Start thread click did not register".
  - It then waits 15 s for the composer, as today. If the composer is not there and the button still reads "Starting thread...", it fails with "the thread start is still in progress".
  - There are no fixed waits, retries or raised timeouts.
  - The pending button is the right signal, because it is what a user sees after a click that registered.

### Also found (out of scope)

In T6, a thread started while pi was still starting showed its first prompt in the transcript only about 30 s after the thread opened. The reply came right after. This happened in 4 of 4 runs. It is a separate bug in sending the first message of a thread started before pi was ready. It is reported to the lead and is not part of this change.
