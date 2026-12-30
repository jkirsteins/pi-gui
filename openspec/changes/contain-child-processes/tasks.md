# Tasks

Read design.md first. Work in this order. Until task 1 passes, start the desktop app only through the stand-in terminal. An error in the leader test could otherwise end the pi-gui you run in. Never run the helper by hand with the pid of an app you did not open for the test.

## 1. The helper, and pi-gui started from a terminal

- [x] 1.1 Copy `design-spike/process-guard.c` from the task's scratch folder to `apps/desktop/resources/process-guard.c`. Keep the leader test as it is. In `apps/desktop/scripts/build-notification-status-helper.mjs`, also build it to `build/native/pi-gui-process-guard` with `xcrun clang -O2 -Wall -Wextra -mmacosx-version-min=11.0`. Run `pnpm --dir apps/desktop run build:notification-helper` and see it build without warnings
- [x] 1.2 Write `apps/desktop/tests/helpers/macos-app-launch.ts` and `apps/desktop/tests/helpers/stray-process.pl` (design.md decision 6), and export `buildDesktopLaunchEnv` from `electron-app.ts`. Create `apps/desktop/tests/core/process-guard.spec.ts`, skipped when the platform is not `darwin`, with the test "the terminal that started pi-gui and its other processes keep running". The stand-in terminal's script starts `sleep 600`, then the Electron binary with the desktop folder and `--remote-debugging-port=0`, then `sleep 599`, writes the pids to files, and waits. Run it. It passes already, because nothing is guarded yet
- [x] 1.3 Write `apps/desktop/electron/platform/process-guard.ts` (design.md decision 2, without the second start and without `ready`, which come in 2.3) and start it from `apps/desktop/electron/main.ts`. Run the test from 1.2 and see it pass
- [x] 1.4 Prove that the test can fail: in a scratch edit, make `owned_coalition` in the C file return the coalition without the parent and age tests. Run only the test from 1.2, which runs in its own coalition, and see it fail. Revert the edit, build again and see it pass. Commit with the change folder and push

## 2. Crash and next launch

- [x] 2.1 Write the test "a killed app leaves no stray process". Run it once with the start of the watchdog in `main.ts` commented out, and see it fail. Restore the line and see it pass. Then set `GRACE_SECONDS` in the C file to 0 in a scratch edit, build, and see it fail because the tidy process could not write its file. Revert, build and see it pass
- [x] 2.2 Write the test "the next launch ends what an earlier run left". Prove that it can fail: in a scratch edit, remove the loop over the records in the C file, and see the test fail. Revert, build and see it pass

- [x] 2.3 Write the test "a watchdog that dies at its start leaves no gap" with a stand-in shell script (design.md decision 2, `PI_APP_TEST_PROCESS_GUARD`). Run it and see it fail. Add the second start and the wait for `ready` in `main.ts`, and see it pass. Commit and push

## 3. Normal quit and restart

- [x] 3.1 Write the test "a normal quit ends stray processes and keeps the editor". Check the stray process at once when main is gone. Run it and see it fail, because the watchdog needs 2 s more
- [x] 3.2 Add `endOtherProcesses` and call it in the `before-quit` handler (design.md decision 3). Run the test and see it pass
- [x] 3.3 Write the test "a restarted app is guarded too". Run it and see it fail
- [x] 3.4 Add `relaunchOptions` and the `will-quit` handler (design.md decision 4). Run the test, `apps/desktop/tests/core/app-quit.spec.ts` and `apps/desktop/tests/core/hydrate-recovery.spec.ts`, and see them pass. Commit and push

## 4. Packaged app

- [x] 4.1 Add the script `test:prod:packaged-process-guard` to `apps/desktop/package.json`, in the form of `test:prod:packaged-terminal`. Write `apps/desktop/tests/production/packaged-process-guard.spec.ts` with the test "the packaged app contains its processes". It opens the bundle from `resolvePackagedAppBundle()`, and it checks that the watchdog's path is inside that bundle's `Contents/MacOS` folder. Run it and see it fail, because the helper is not in the bundle
- [x] 4.2 Add the helper to `mac.extraFiles` in `apps/desktop/electron-builder.yml`, next to the notification helper, and check for it in `apps/desktop/scripts/assert-packaged-runtime-deps.mjs` as for the notification helper. Run the script from 4.1 and see it pass. Commit and push

## 5. Checks

- [x] 5.1 Run `openspec validate contain-child-processes --strict` and `pnpm check`, and see both pass
- [x] 5.2 Run every scenario's Verified by command from `openspec/changes/contain-child-processes/specs/process-containment/spec.md`, and see each pass. After the last one, check with `ps` that no test app, stray process or `pi-gui-process-guard` of the test runs is left

## 6. Review fix round 1

See "Review fix round 1" in design.md. Do 6.1 before you open the app for any other test.

- [x] 6.1 Add the third run to the test "the terminal that started pi-gui and its other processes keep running": the script starts the app, then `sleep 599`, writes the pids and exits without waiting. Check first that the shell is gone and that the app's parent pid is 1. Run it against the old helper and see the third run fail (finding 1)
- [x] 6.2 Replace `apps/desktop/resources/process-guard.c` with `design-spike/process-guard-v3.c` from the task's scratch folder (v2 has a wrong rule for who leads). In the third run of the test from 6.1, force the bad order: start the app with `(while kill -0 $$ 2>/dev/null; do sleep 0.1; done; exec <app>) &`, so that the app's program starts only after the launcher is gone. `$$` is the launcher there, and `$!` is the pid of the app. See the third run fail with v2 each time in 3 runs. Then build v3 without warnings and see the whole test pass with `--repeat-each=10` (findings 1, 2, 3, 5 and 6)
- [x] 6.3 In `apps/desktop/electron/platform/process-guard.ts`, keep the `ChildProcess` of the watchdog that printed the id instead of its pid. `relaunchOptions` calls `kill("SIGKILL")` on it. `endOtherProcesses` spares its pid only while its `exitCode` and `signalCode` are both `null` (finding 4)
- [x] 6.4 Add the late process to `stray-process.pl` as a third kind, and use it as the tidy process in "a killed app leaves no stray process". Take the order from `design-spike/stray-process-v2.pl`: do not fork inside the signal handler, and block SIGTERM around the fork. If not, the late process can miss its SIGTERM. See the test fail with the old helper and pass with the new one (finding 5)
- [x] 6.5 In "a watchdog that dies at its start leaves no gap", let the stand-in write a file at its second start, after the 5 s wait. When the window is ready, check that the files of both starts exist, before the checks of the record and the watchdog. See the test fail in two scratch edits, one without the stand-in override in `main.ts` and one without `await processGuard?.ready` (finding 7)
- [x] 6.6 Write the test "a crash during the cleanup of old leftovers still ends everything". Make the earlier runs with `makeScriptApp`: the script starts a stubborn stray process and runs `pi-gui-process-guard watch $$ <userData>/process-guard`. Wait for its record, then end the watchdog and the script with SIGKILL. No earlier run needs the desktop app. Open the app without waiting for its window, and take the pid of main from `lockPid`. See the test fail with the old helper and pass with the new one (finding 6)
- [x] 6.7 Run `openspec validate contain-child-processes --strict`, `pnpm check` and every Verified by command in the spec, build the packaged app again before its test, and see all pass. Commit and push

## 7. Review fix round 2

See "Review fix round 2" in design.md. No finding is refuted.

- [x] 7.1 In `apps/desktop/tests/core/process-guard.spec.ts`, extend the test "a crash during the cleanup of old leftovers still ends everything". After the check that six records exist, write 1000 more empty files into `records`, named `<boot>-<1000000000000000 + n>` for n from 1 to 1000. `<boot>` is the output of `/usr/sbin/sysctl -n kern.bootsessionuuid`, read as in the test "a watchdog that dies at its start leaves no gap". Use ids of this size only: a small id could be the coalition of a running app. Read `earlier` again after this, so that the wait for the new record still works. See the test fail with the current helper, because stray processes stay (finding 2, rule 2)
- [x] 7.2 Replace `apps/desktop/resources/process-guard.c` with `design-spike/process-guard-v4.c` from the task's scratch folder, without other edits. Build it without warnings and see the test from 7.1 pass with `--repeat-each=3` (findings 1 and 2, rule 2). Finding 1 has no permanent test, see the Review bar. Its proof is the spike `design-spike/fix3/race.sh`
- [x] 7.3 Run `openspec validate contain-child-processes --strict`, `pnpm check` and every Verified by command in the spec, build the packaged app again before its test, and see all pass. Commit the change folder with the code, and push
