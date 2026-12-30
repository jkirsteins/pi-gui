## Context

macOS puts each app that launchd or LaunchServices starts in a coalition. Every process the app starts joins it, and a process cannot leave it with `setsid`, `setpgid` or a double fork. Only a launch through launchd or LaunchServices makes a new one. macOS counts an app as running while its coalition has a process. This is why a leftover test app led to the "Allow this app to run in the background" prompt.

pi-gui today tracks only children that a runtime process starts with `detached: true` (`apps/desktop/electron/runtime/child-tracking.ts`). Main ends those groups when a runtime ends. That code stays.

## Goals / Non-Goals

**Goals:** on macOS, no process that pi-gui starts outlives it, after a quit, a crash or a force quit. pi-gui never ends anything it did not start.

**Non-Goals:** Windows, Linux, processes meant to outlive pi-gui, new settings or prompts, and any change to how processes are started.

## Decisions

### 1. One helper program with two commands

`apps/desktop/resources/process-guard.c` builds to `pi-gui-process-guard`. A C program is needed because the calls it uses are not available in Node. It needs no entitlement, permission, login item or launch agent.

- `watch <mainPid> <recordsDir>`: the watchdog.
- `end <coalitionId> <sparePid>...`: ends a coalition now, except the spared processes. Exits 0 when nothing is left, else 1.

The proven source is `design-spike/process-guard-v4.c` in the task's scratch folder. It works like this:

- **Which id.** `proc_pidinfo` flavor 20 gives two ids per process. The helper uses the second one, the jetsam coalition id. macOS uses the first one, the resource id, again when the same app is opened again. So the first id cannot tell a new run from an old one.
- **Who leads.** Main leads its coalition when launchd itself started it. Flavor 17 gives the unique id and the version of the process that started main. Both must be those of launchd (pid 1). The id alone is not enough: when a launcher exits before main has called `exec`, macOS records launchd's id. The version stays that of the launcher, so an app that lost its parent does not pass. launchd makes a new coalition for each app it starts. When main does not lead, the watchdog exits with code 0 and prints nothing.
- **Watching.** `kqueue` with `EVFILT_PROC` and `NOTE_EXIT`. No polling. The watch starts before the leader test, so an early exit of main is not missed.
- **Ending.** Every 20 ms it lists the processes. It sends SIGTERM once to each process in the coalition, and SIGKILL 2 s after that process got its SIGTERM. A process that it first sees more than 6 s after the cleanup began gets SIGKILL at once, so processes that keep starting new ones end too. It stops when nothing is left, or after 8 s. It skips itself, the spared pids and XPC services.
- **When nothing is left.** A list of pids is not proof, because a process can start another one and exit while the helper reads the list. So the helper also asks the kernel for the number of tasks in the coalition, with `proc_listcoalitions`. A fork adds the child to this number before the parent can exit. The coalition is empty when the number is not higher than the number of skipped processes, and all of those still run after the count. The symbol is linked weakly. Without it, the helper uses the list only.
- **Signalling.** It uses `proc_signal_with_audittoken` with the pid and the process version from flavor 17. The kernel refuses the signal when another process has the pid now. The version is read before the coalition id, so the check covers both. The symbol is linked weakly. On a macOS without it, the helper compares the unique id right before `kill`.
- **XPC services.** These are processes with parent pid 1 and a path that contains `.xpc/Contents/MacOS/`. launchd runs and ends them. Signalling them made each quit take the full 2 s.
- **Records.** The watchdog writes one empty file per run, named `<boot session id>-<coalition id>`. When it cannot, it exits with code 1 and prints nothing. Then it prints the coalition id on stdout. Then it ends the coalitions of all other records of the same boot together, in the same passes, and deletes each record when its coalition is empty. The number of records has no limit. While it does this, it also waits for main to exit, and then adds main's coalition to the same passes. It deletes records of other boots without signalling, because ids start again after a boot.
- **Signals.** The watchdog ignores SIGTERM, SIGHUP, SIGINT and SIGPIPE.

### 2. Main starts the watchdog

New module `apps/desktop/electron/platform/process-guard.ts`:

```ts
export interface ProcessGuard {
  /** Resolves when the run is recorded, or when no watchdog will run. Never rejects. */
  ready: Promise<void>;
  /** Ends every other process of pi-gui's coalition. Never rejects. */
  endOtherProcesses(sparePids: readonly number[]): Promise<void>;
  /** Makes app.relaunch() open the new app in its own coalition. */
  relaunchOptions(): { execPath: string; args: string[] } | undefined;
}
export function startProcessGuard(options: {
  helperPath: string;
  recordsDir: string;
  appBundle: string;
  background: boolean;
}): ProcessGuard;
```

- `startProcessGuard` creates `recordsDir`, starts `watch` with `detached: true`, `cwd: "/"` and stdio `["ignore", "pipe", "ignore"]`, and calls `unref()`. `detached` matters: a watchdog in the process group of an agent's shell died with that shell in a spike.
- `watch` prints the coalition id after it has written the record. So the id on stdout means that the run is recorded.
- When `watch` exits with code 0 before it prints an id, pi-gui does not lead, and there is no guard. When it ends in any other way before that, or cannot start, the module starts it again, up to 3 starts in total. After the third, it logs with `console.error`, and pi-gui works as today.
- `ready` resolves when the id is known, when there will be no guard, or after 10 s. The limit keeps a stuck helper from blocking pi-gui. The watchdog keeps running after the limit, and its id still counts when it comes.
- `main.ts` awaits `ready` in the `whenReady` handler, right after the single instance check and before `installPupSkills`, which is the first step that can start a program. So nothing that could be left behind runs before the record exists. A watchdog that dies later needs no new start: the quit step has the id, and the next launch has the record.
- In test mode only, `PI_APP_TEST_PROCESS_GUARD` replaces `helperPath`.
- `main.ts` calls it on macOS only, right after it has the single instance lock. `recordsDir` is `<userData>/process-guard`. `helperPath` is `path.join(process.resourcesPath, "..", "MacOS", "pi-gui-process-guard")` in a packaged app, and `build/native/pi-gui-process-guard` under `app.getAppPath()` otherwise. `appBundle` is three levels above `process.execPath`'s file: `path.resolve(process.execPath, "..", "..", "..")`. `background` is `appTestMode === "background"`.

`pnpm dev` and Playwright launches also start the helper, and it exits at once because pi-gui does not lead there.

### 3. Normal quit

In the `before-quit` handler, `flush` gets one more step after the flush and the runtime shutdown, also when these failed: `processGuard.endOtherProcesses(app.getAppMetrics().map((metric) => metric.pid))`. The metrics list main and Electron's own helpers, which must stay until Electron exits. The module adds the watchdog's pid to the spared pids while the watchdog runs. It does nothing when there is no coalition id.

This step is inside the existing race with `QUIT_FLUSH_TIMEOUT_MS` (5 s). So it adds no new limit. If the limit ends the wait first, main exits and the watchdog finishes the work.

It runs after the runtime shutdown, not beside it. Otherwise a running command would get a signal while its thread still saves its state.

Quits that skip this handler, such as `app.exit(1)` after a failed start, are covered by the watchdog.

### 4. Restart goes through macOS

`app.relaunch()` starts the new app inside the old coalition. The new app then does not lead it, and the old watchdog can end it. In a spike, this lost the new app in 1 of 6 restarts.

`requestApplicationRelaunch` now only sets `applicationRelaunchRequested` and calls `app.quit()`. A `will-quit` handler calls `app.relaunch(processGuard?.relaunchOptions())` when the flag is set. It must be `will-quit`: `app.relaunch()` starts its own helper process at once, and the quit step of decision 3 would end that process.

When main leads its coalition, `relaunchOptions()` ends the watchdog with `watchdog.kill("SIGKILL")` on its `ChildProcess`, which sends nothing when the watchdog is gone already, and returns `{ execPath: "/usr/bin/open", args: ["-n", ...(background ? ["-g"] : []), appBundle, "--args", ...process.argv.slice(1)] }`. The watchdog must go first, or it could end `open` before the new app starts. Its record stays, so the new app's watchdog ends anything left. `open` passes the environment on. When main does not lead, `relaunchOptions()` returns `undefined`, and the restart works as today.

### 5. Editors need no change

On macOS, `detect-editors.ts` returns only app bundles, and `buildEditorLaunchCommand` opens them with `open -a`. They get their own coalition.

### 6. Tests open the app through macOS

Playwright's `electron.launch` starts the app as its own child, so the app does not lead a coalition. The tests use `open -n` with `--remote-debugging-port=0` and connect with `chromium.connectOverCDP`. The port is in `<userData>/DevToolsActivePort`. The pid of main is in the target of the `<userData>/SingletonLock` link. Seven of the eight tests use the dev build, so they need no packaging and run in the core lane.

New helper `apps/desktop/tests/helpers/macos-app-launch.ts`, for both spec files:

- `openThroughMacos({ appBundle, args, userDataDir, options })` returns `{ window, mainPid }`. It builds the environment with `buildDesktopLaunchEnv`, which `electron-app.ts` then exports, and passes each variable that differs from `process.env` with `--env`. It uses `open -n -g -j`. It deletes an old `DevToolsActivePort` first, then waits for the file and for `window.piApp`. Right after another run ended, `open` can fail with error -600, so it tries again for up to 5 s.
- `startStrayProcess(window, dir, kind)` sends a `!` command that runs `/usr/bin/perl` with `apps/desktop/tests/helpers/stray-process.pl`, and returns the pid that the script writes. The script forks, calls `setsid`, forks again, ignores SIGTERM, closes its stdio, writes its pid and sleeps for 600 s. With the kind "tidy" it does not ignore SIGTERM: it then works for 1.5 s, writes `<pid file>.done` and exits. Closing stdio matters, or the shell command does not end.
- `watchdogPid(mainPid)` finds the process whose command contains `pi-gui-process-guard watch <mainPid>`.
- `requestQuit(mainPid)` calls `terminate` on the `NSRunningApplication` of that pid through `osascript -l JavaScript`. This needs no permission.
- The stand-in editor and terminal are small app bundles in the test's folder: an `Info.plist` with `LSUIElement` true and a shell script. The editor goes to `<test HOME>/Applications/<macAppName>.app`. Its name is the first `macAppName` in `EDITOR_CATALOG` that `/Applications` does not have, so that no real editor opens.

Every test ends all pids it knows in a `finally` block.

## Spike results

All on macOS 27.0.1, arm64, with Electron 37.10.3. "Child" is a process with its own session.

| Question | Result |
| --- | --- |
| Does a child with its own session stay in the coalition? | Yes, in the packaged app and in the dev build, started from the composer with `!`. |
| Does it leak today? | Yes. It was alive 3 s after SIGKILL, SIGTERM, Force Quit and Quit of the real app. |
| SIGKILL of main, with the watchdog | It woke after about 13 ms. All gone in 0.04 to 0.21 s, or 2.07 s when the child ignores SIGTERM. Same result with the real packaged app and the real dev build. |
| Force Quit (`forceTerminate`), child ignores SIGTERM | All gone, 3 of 3 in a small app and 2 of 2 in the real app. One earlier run failed because the test script had put the watchdog in the shell's process group. |
| Normal quit with the `end` step (small app) | 42 to 49 ms of cleanup, or 2.07 s when the child ignores SIGTERM. All gone. |
| Normal quit with the `end` step (copy of the real build, one child that ignores SIGTERM and one that cleans up for 1.5 s) | 3 of 3: both gone before main exited, the tidy child had finished its cleanup, the editor stayed. The step started 44 to 63 ms after the quit and took 2.05 to 2.08 s. Main was gone after 2.3, 2.8 and 5.9 s on a very busy machine. |
| SIGKILL of main with the same two children (copy of the real build) | The tidy child finished its cleanup and was gone after 1.6 s, the other child after 2.1 s. |
| Same, with a helper that sends SIGKILL at once | 2 of 2: the tidy child could not finish its cleanup, so the check can fail. |
| Normal quit time of the real app today, without any change | 2.4 s and 4.3 s in two packaged runs on a busy machine, 0.3 s in the dev build. |
| Watchdog and main both killed | The child lives until the next launch, which ends it within 0.5 s. |
| Watchdog and main killed as soon as main is up, before the fix | With a newly built helper, 2 of 3 runs had no record, and the next launch did not end the child. In every run with a record (3 of 3), it did. |
| Why the record comes late | The first start of a newly built helper is slow: 227 to 386 ms in 6 builds, later starts 9 to 112 ms (load average above 400). The probable reason is the check that macOS does on a new program. Only the times were measured. |
| How long pi-gui waits for the record | 17 to 21 ms, and 232 ms at a first start. |
| Watchdog killed before its record, then started again 5 s late (copy of the real build) | With the wait and the second start, 2 of 2: the record existed when the window was ready, and after a kill of both, the next launch ended the child. With the second start but without the wait, 2 of 2: no record, and the child survived the next launch. |
| Leftover record of another boot | Deleted. The process with that coalition id was not signalled. |
| Which id is new per launch? | Only the jetsam id. A plain `open` got the resource id 434880 every time. |
| Open again while the old watchdog still works | The new app stayed. The old child ended. |
| Started by a stand-in terminal, then quit or SIGKILL | Shell, older `sleep` and younger `sleep` stayed. With the leader test removed from the helper, all three were ended, so the check can fail. |
| Editor opened with `open -a` | Still running after a quit and after SIGKILL. |
| Restart with plain `app.relaunch()` | Same coalition. The new app was lost in 1 of 6. |
| Restart with `open -n` from `will-quit` | 5 of 5: new coalition, old child gone, and the new app's child ended after SIGKILL. |
| Hardened runtime | The helper works when signed ad hoc with the hardened runtime. The existing notification helper in the same folder is signed by the normal packaging. |
| Dock and memory | The watchdog is not in `lsappinfo`. It uses about 1.7 MB. |

One early run did not end a leftover at the next launch. The cause is a gap between the start of the watchdog and its record. That run used a helper that was built 2 s earlier, so its first start was slow, and the test killed it before it wrote the record. The next launch in that run found no record. The same steps with newly built helpers gave the same result in 2 of 3 runs. A user could have this gap at the first start after an update, because the helper is then new to macOS too. Decision 2 closes it: pi-gui waits for the record, and starts the watchdog again when it dies before that.

## Review fix round 1

All seven blocking findings are accepted. Each was repeated, and each fix was proven, with small apps opened through `open -n`. "Old" is the helper of the first review, "new" is `design-spike/process-guard-v2.c`. For finding 1, "new" is `design-spike/process-guard-v3.c`, which differs only in the rule for who leads.

| Finding | Old | New |
| --- | --- | --- |
| 1. A launcher starts main and a `sleep`, then exits | The `sleep` was ended after SIGKILL of main | 120 of 120: no guard, the `sleep` stayed. See below |
| 2. Records folder with mode 0500 | Printed an id, no record | Exit code 1, nothing printed |
| 3. Pid reused between the check and the signal | The code does not notice it | The kernel refused a signal with the wrong version (ESRCH) and accepted one with the right version |
| 4. Watchdog gone, its pid reused, then Restart | The code sends SIGKILL to the pid | `ChildProcess.kill()` returned false after the exit and sent nothing |
| 5. A process that starts 1 s into the cleanup and needs 1.5 s after SIGTERM | Ended without its cleanup | 4 of 4 finished it. All gone after 2.8 to 3.3 s |
| 5. A process that starts a new one each time it gets SIGTERM | Not tried | All gone, watchdog gone after 8.7 s |
| 6. Five old coalitions with a process that ignores SIGTERM, then SIGKILL of main at once | Main's own stray process gone after 12.4 s | 2.05 s, and all five old ones gone |
| 7. The startup test does not check that the stand-in ran | See the review log | Test fix, see task 6.5 |

The new helper also passed with the copy of the real build: a quit, SIGKILL of main, and a watchdog that dies at its start. The weakly linked fallback passed finding 5 too.

**Finding 1, the rule for who leads.** The first fix compared only the parent id. It was wrong: in the test, about 2 of 5 runs still ended the `sleep`. The cause is the order of the launcher's exit and main's `exec`. The rule now compares the parent version too. Each run below was a small app opened with `open -n`, and main got SIGKILL at the end.

| Launch | Runs | Parent id is launchd's | Id only (v2) | Id and version (v3) |
| --- | --- | --- | --- | --- |
| Launcher exits before `exec`, forced in C | 10 with v2, 50 with v3 | All | Wrong in 10 of 10 | Right in 50 of 50 |
| The same, forced in a shell script | 20 with v2, 20 with v3 | All | Wrong in 20 of 20 | Right in 20 of 20 |
| Launcher exits at once, order not forced | 20 with v2, 50 with v3 | 16 of 20, 41 of 50 | Wrong in 16 of 20 | Right in 50 of 50 |
| Opened with `open -n` | 50 with v3 | All | Not run | Right in 50 of 50: guard started, `sleep` ended |

"Right" for the first three rows means no guard and the `sleep` still running. The ids alone were also read for 300 more launches without the helper, 50 for each of six ways to start and exit. The id rule was wrong in 188, the new rule in none. All 47 apps with parent pid 1 that ran on the Mac, with Finder, the Dock and the user's own pi-gui, had launchd's id and version. v3 also passed one quit and one SIGKILL in the copy of the real build, and one SIGKILL in the packaged app.

**Contract changes.** These need an amendment:

- Requirement "No process pi-gui starts outlives pi-gui on macOS": the 2 s count for each process, and a limit of 6 s for processes that keep starting new ones.
- Scenario "A killed app leaves no stray process": the tidy process also starts a late process.
- New scenario: "A crash during the cleanup of old leftovers still ends everything".
- Requirement "pi-gui never ends processes it did not start": the rule for who leads. Its scenario gets a run in which the launcher exits first.

Not changed: the scenario for the watchdog that dies at its start. Its test must only check what the scenario already says.

## Review fix round 2

Both blocking findings are accepted under rule 2. "v3" is the helper of the second review, "v4" is `design-spike/process-guard-v4.c`. All runs used small apps opened with `open -n`.

| Finding | v3 | v4 |
| --- | --- | --- |
| 1. The last process forks and exits between the pid list and the check. A pause of 1.5 s after the list forces this order | The new process stayed and its record was gone, 10 of 10 | 30 of 30: the new process ended |
| 1. The same without a pause: a process that moves to a new pid about 800 to 2000 times in 1 s | It ended, 20 of 20. So this order is rare | 20 of 20: it ended |
| 2. 1006 records: six with a stray process, 1000 whose coalition is gone | 751 records stayed, and 4 and 6 of the six stray processes, in 2 runs | 3 of 3: no record and no stray process stayed. The watchdog was gone after 2.3 to 2.5 s |

**Finding 1.** A second empty pass would make the gap smaller, but would not close it. The kernel's number closes it. An ordinary app may read it. It took 0.9 ms for 773 coalitions, and was equal to a full scan in all 773. It does not make a quit slower: with three processes that had ended but were not yet reaped, a spared process, and a spared process that ended during the cleanup, `end` took 57 to 72 ms in 5 runs, and 68 ms with v3.

**Finding 2.** The limit of 256 is removed. It is very unlikely that one boot collects so many records, but the limit has no use. The limit for pids is now 100000, which is higher than any pid on macOS.

v4 also passed the runs of round 1 again (one or more runs each), two quits and one SIGKILL in the copy of the real build, a watchdog that dies at its start, and one SIGKILL in the packaged app.

**Contract changes.** None. No requirement, scenario or Verified by line changes. The Review bar gets one more point, about finding 1.

## Review bar

The checks prove, on macOS: a stray process with its own session that ignores SIGTERM ends on a normal quit before main exits, after SIGKILL, at the next launch when the watchdog was killed too, and after a restart. They prove that a process which needs 1.5 s after SIGTERM can finish its cleanup, on a quit and after SIGKILL of main. They prove the same for a process that starts during the cleanup, and that old leftovers do not delay the cleanup after a crash. They do not measure the 2 s exactly. They prove that the run is recorded before the window opens, also when the first watchdog dies at once. They prove that the watchdog exits after its work, that an editor from "Open in editor" stays, that a terminal which started pi-gui and its processes stay, also when the terminal is gone before pi-gui, and that the helper works from the packaged app.

They do not prove:

- That macOS never shows the background prompt. No test can trigger it on demand. The checks prove that its known cause is gone.
- The rule for records of an earlier boot, the choice of the jetsam id, and that the watchdog stays out of the Dock. Only the spikes show these.
- The limit of 6 s for processes that keep starting new ones. Only a spike shows it.
- That a process which starts another one and exits at the moment of the pid list does not escape. A test cannot force this order without a pause in the helper. Only a spike shows it.
- A process that runs as another user, for example through `sudo`. pi-gui may not signal it, so it can stay.
- A process that a tool starts through launchd or LaunchServices, such as `open` or `launchctl`. It is not in pi-gui's coalition and keeps running, as decided for editors.
- That a signal never reaches a process that got a reused pid. A test cannot force a reused pid. A spike shows that the kernel refuses such a signal.
- A records folder that cannot be written. A spike shows that the helper then fails instead of reporting a record. This leads to the next point.
- A helper that fails 3 times or needs more than 10 s to start. pi-gui then opens without a record, and works as today until the watchdog is up.

These are accepted risks.

**CI.** All eight tests skip on other systems. Pull requests run the core lane on Linux, so CI does not run these tests before a merge. The core lane on macOS runs the seven dev build tests on pushes to `main`. No CI job runs the packaged test. The scenario checks in this task run on the user's Mac.

## Risks / Trade-offs

- [A bug in the leader test could end the terminal, or the pi-gui in which an agent runs the tests] The terminal scenario is built and passes first, in its own coalition, before any other test starts the app. See the order in tasks.md.
- [Everything from pi-gui's own terminal panel ends with pi-gui, for example `tmux` or `nohup` servers] This is the decided behaviour. TASK-250 covers processes that must stay.
- [Flavors 17 and 20 and `proc_listcoalitions` are not in Apple's public headers] They need no rights, and their layout is in Apple's open source kernel. If a later macOS removes the flavors, the leader test fails and pi-gui works as today. The checks then fail.
- [A process that ignores SIGTERM adds up to 2 s to a quit] The 5 s limit of the quit handler still holds.
