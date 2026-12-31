# process-containment Specification

## Purpose

TBD - created by archiving change contain-child-processes. Update Purpose after archive.

## Requirements

### Requirement: No process pi-gui starts outlives pi-gui on macOS

On macOS, when pi-gui leads its coalition, every process in it SHALL end with pi-gui, also one in its own process group or session. On a normal quit, pi-gui SHALL end them before it exits, without a prompt. After a crash or a force quit, a watchdog SHALL end them, then exit. Each process SHALL get SIGTERM first, and SIGKILL if it still runs 2 s later; one that appears over 6 s into the cleanup gets SIGKILL at once. Apps that macOS starts for pi-gui SHALL keep running.

#### Scenario: A normal quit ends stray processes and keeps the editor

- **GIVEN** the desktop app was opened with `open -n`, a thread's `!` command started a stray process (own session, parent pid 1, ignores SIGTERM) and a tidy process (the same, but on SIGTERM it works for 1.5 s, then writes a file and exits), and "Open in editor" opened a stand-in editor app
- **WHEN** macOS asks the app to quit, as Quit in the Dock does
- **THEN** the app's process exits within 10 s, and when it exits, both processes are already gone and the tidy process has written its file
- **AND** the watchdog is gone within 5 s after that, and the editor is still running
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/process-guard.spec.ts -g "a normal quit ends stray processes and keeps the editor"`

#### Scenario: A killed app leaves no stray process

- **GIVEN** the desktop app was opened with `open -n`, a thread's `!` command started a stray process (own session, parent pid 1, ignores SIGTERM) and a tidy process (the same, but on SIGTERM it works for 1.5 s, then writes a file and exits; 1 s into this work it starts a late process, which on its own SIGTERM works for 1.5 s, then writes a file and exits), and "Open in editor" opened a stand-in editor app
- **WHEN** the app's main process gets SIGKILL
- **THEN** all three processes and the watchdog are gone within 5 s, the tidy and the late process have each written their file, and the editor is still running
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/process-guard.spec.ts -g "a killed app leaves no stray process"`

#### Scenario: A restarted app is guarded too

- **GIVEN** the desktop app was opened with `open -n`, and a thread's `!` command started a stray process (own session, parent pid 1, ignores SIGTERM)
- **WHEN** the window calls `relaunchApplication`, and a thread in the restarted app starts a second stray process, and the restarted app's main process gets SIGKILL
- **THEN** after the restart, a new main process with the same user data folder shows its window, and the first stray process is gone
- **AND** after the SIGKILL, the second stray process and the new watchdog are gone within 5 s
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/process-guard.spec.ts -g "a restarted app is guarded too"`

#### Scenario: The packaged app contains its processes

- **GIVEN** the packaged app was opened with `open -n`, and a thread's `!` command started a stray process (own session, parent pid 1, ignores SIGTERM)
- **WHEN** the app's main process gets SIGKILL
- **THEN** the watchdog that ran from the app bundle's `Contents/MacOS` folder and the stray process are gone within 5 s
- **Verified by:** `pnpm --dir apps/desktop run test:prod:packaged-process-guard`

### Requirement: The next launch ends leftovers of earlier runs

On macOS, when pi-gui leads its coalition, a launch SHALL end every process left by earlier runs with the same user data folder, also when the watchdog of that run was killed. For this, pi-gui SHALL wait up to 10 s for the watchdog to record the run before it shows a window or starts a thread, terminal or service, and SHALL start the watchdog again when it dies before that. A launch SHALL not signal anything for a run from before the last boot.

#### Scenario: The next launch ends what an earlier run left

- **GIVEN** the desktop app was opened with `open -n`, a thread's `!` command started a stray process (own session, parent pid 1, ignores SIGTERM), the watchdog and then the app's main process got SIGKILL, and the stray process is still running 1 s later
- **WHEN** the app is opened with `open -n` again with the same user data folder
- **THEN** the stray process is gone within 5 s after the new window is ready, and the new app is still running
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/process-guard.spec.ts -g "the next launch ends what an earlier run left"`

#### Scenario: A watchdog that dies at its start leaves no gap

- **GIVEN** a stand-in for the watchdog program that kills itself on its first start, and on its second start waits 5 s and then becomes the real program
- **WHEN** the desktop app is opened with `open -n`
- **THEN** when its window is ready, the record of this run exists and the watchdog is running
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/process-guard.spec.ts -g "a watchdog that dies at its start leaves no gap"`

#### Scenario: A crash during the cleanup of old leftovers still ends everything

- **GIVEN** six earlier runs with the same user data folder, each a stand-in app opened with `open -n` whose watchdog and main process got SIGKILL, and each left its record and a stray process (own session, parent pid 1, ignores SIGTERM)
- **WHEN** the desktop app is opened with `open -n`, and its main process gets SIGKILL as soon as the record of its own run exists
- **THEN** its watchdog and all six stray processes are gone within 5 s
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/process-guard.spec.ts -g "a crash during the cleanup of old leftovers still ends everything"`

### Requirement: pi-gui never ends processes it did not start

When pi-gui does not lead its coalition, for example because a terminal or a test runner started it, pi-gui and the watchdog SHALL signal no process of that coalition, at launch, at quit and after a crash. pi-gui leads its coalition only when launchd itself started it. An app that another process started does not lead, also when that process is gone.

#### Scenario: The terminal that started pi-gui and its other processes keep running

- **GIVEN** a stand-in terminal app, opened with `open -n`, whose shell starts one `sleep`, then the desktop app, then a second `sleep`
- **WHEN** the app quits normally in one run, and its main process gets SIGKILL in another run
- **THEN** in both runs, 4 s after the app's main process is gone, the shell and both `sleep` processes are still running, and no watchdog is running
- **AND** in a third run, where the shell starts only the app and then one `sleep`, and exits at once, that `sleep` is still running 4 s after the app's main process got SIGKILL
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/process-guard.spec.ts -g "the terminal that started pi-gui and its other processes keep running"`
