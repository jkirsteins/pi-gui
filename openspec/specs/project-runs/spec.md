# project-runs Specification

## Purpose

Lets the user run a project's own scripts from the sidebar without an agent: find the scripts of the project folder, start one, watch its output, stop it, and keep its result. A script run belongs to no thread. It is not a thread's agent run.

## Requirements

### Requirement: Scripts are discovered from package.json and the Makefile

The app SHALL list a project folder's root `package.json` scripts, the scripts of each workspace package in its `pnpm-workspace.yaml`, and the targets on simple rule lines of its root `Makefile`, each with its name and command. Root scripts SHALL run with pnpm when the `packageManager` field names pnpm or `pnpm-lock.yaml` exists, else with npm. Workspace scripts SHALL run with `pnpm --filter <name>`, targets with `make`. A changed file SHALL show the next time the scripts are listed.

#### Scenario: Scripts come from the root, the pnpm workspace packages and the Makefile

- **WHEN** the scripts are listed for a folder whose `package.json` has `"packageManager": "pnpm@10.0.0"` and the scripts `build` (`tsc -b`) and `dev` (`vite`), whose `pnpm-workspace.yaml` lists `packages/*` and `tools`, with `packages/web/package.json` named `@acme/web` with the script `dev` (`vite --port 4173`), `tools/package.json` named `tools` with the script `gen` (`node gen.js`), `packages/empty/` without a `package.json`, and a `Makefile` with the lines `PBXPROJ := App.xcodeproj/project.pbxproj`, `.PHONY: build test`, `build: deps`, a tab-indented recipe line `cc -o x: y`, `test lint: build`, `%.o: %.c` and `.hidden:`; and then `"lint": "eslint ."` is added to the root `package.json` and the scripts are listed again
- **THEN** the first list holds, in this order, the root scripts `build` (runs `pnpm run build`, shows `tsc -b`) and `dev`, the `@acme/web` script `dev` (runs `pnpm --filter @acme/web run dev`, shows `vite --port 4173`), the `tools` script `gen`, and the Makefile targets `build`, `test` and `lint` (each runs and shows `make <target>`); the second list also holds the root script `lint`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/project-scripts.spec.ts --grep "scripts come from the root, the pnpm workspace packages and the makefile"`

#### Scenario: pnpm is used when the folder says so, npm otherwise

- **WHEN** the scripts are listed for four folders: one whose `package.json` has `"packageManager": "pnpm@10.0.0"` and the script `x`, and no lockfile; one with the script `x` and only `pnpm-lock.yaml`; one with the script `x` and only `package-lock.json`; and one with no `package.json` and a `Makefile` with the target `lint`
- **THEN** `x` runs as `pnpm run x`, `pnpm run x` and `npm run x`; the last folder lists only the Makefile target `lint`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/project-scripts.spec.ts --grep "pnpm is used when the folder says so, npm otherwise"`

### Requirement: The project header has a Run menu

Every primary project's header row SHALL have a Run button left of `+`, labelled `Run a script in <project>` and always visible like `+` and `...`. Its menu SHALL show `Runs in <folder name> on <branch>`, a search field on name and command, and the sections Running, Pinned and All scripts, grouped by source, or `No scripts found in package.json or Makefile`. Pins SHALL be saved per project in pi-gui's user data folder and survive a restart.

#### Scenario: The menu lists, searches and pins the scripts

- **WHEN** a git project on branch `main` with root scripts, a workspace package `@acme/web` with the script `dev`, and a `Makefile` target `build` is open next to a second project with no scripts, and the user hovers the first project's header, opens its Run menu, types `dev` in the search field, clears it, pins the root script `hello`, restarts the app on the same user data folder and opens the menu again
- **THEN** the button labelled `Run a script in <project>` sits before the `New thread in <project>` button; the menu header reads `Runs in <folder> on main`; All scripts shows the groups `package.json`, `@acme/web` and `Makefile` with each command; the search leaves only the scripts whose name or command contains `dev`; after the pin and after the restart the Pinned section lists `hello`; the project folder holds no new file; the second project's Run button is disabled with the tooltip `No scripts found in package.json or Makefile`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/project-runs.spec.ts -g "the menu lists, searches and pins the scripts"`

#### Scenario: The Run button is visible without hover

- **WHEN** a project with scripts is open and the pointer is away from its header, the header has no focus and the Run menu is closed
- **THEN** the button labelled `Run a script in <project>` is enabled and has computed opacity `1`, the same as the `New thread in <project>` button
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/project-runs.spec.ts -g "the run button is visible without hover"`

### Requirement: An active script cannot start twice in a project

While a script has an active run in a project, the menu SHALL list the run under Running with its elapsed time and Stop, and SHALL show Stop and Show instead of Run for that script in the Pinned and All scripts sections. Show SHALL select the run. The app SHALL refuse a request to start that script again in that project.

#### Scenario: An active script shows Stop and Show instead of Run

- **WHEN** the user pins `serve`, starts it from the menu, opens the menu again, and clicks Show on `serve` in All scripts; and then the renderer API is asked directly to start `serve` in the same project
- **THEN** the Running section lists `serve` with an elapsed time and Stop; the `serve` rows in Pinned and All scripts show Stop and Show and no Run; Show opens the run view of that run; the direct request fails with an error that says the script is already running, and the project still has exactly one active run
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/project-runs.spec.ts -g "an active script shows stop and show instead of run"`

### Requirement: Choosing a script starts a script run in the project folder

Run SHALL start the script with the project folder as the working folder and SHALL NOT change the selection. pi-gui SHALL run no git command for a run. The branch label SHALL be read from the `HEAD` file of the nearest `.git` at or above the project folder.

#### Scenario: A script runs in the project folder and its row appears under the project

- **WHEN** a thread is selected and the user starts the root script `where` from the Run menu of a git project on branch `main`; `where` prints its working folder and exits 0
- **THEN** the thread stays selected; a run row `where` with the label `main` appears in that project's list in the sidebar; the row ends in the succeeded state; its output, read through the run view, holds the project folder path
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/project-runs.spec.ts -g "a script runs in the project folder and its row appears under the project"`

#### Scenario: The run owner runs no git command and labels a subfolder project

- **WHEN** a run owner whose process starter records every command starts the root script `x` (`npm run x`) of a project folder `sub` that is a subfolder of a git repository on branch `main` and has no `.git` of its own
- **THEN** the recorded commands are the shell environment read and `npm run x` in `sub`, and none of them is `git`; the run's branch label is `main`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/script-run-owner.spec.ts --grep "the run owner runs no git command and labels a subfolder project"`

### Requirement: A run gets the integrated terminal's environment and no input

A script run SHALL get the environment that the integrated terminal's shell (the shell setting, else `SHELL`, else the platform default) reports when started as a login and interactive shell. If reading it fails or takes more than 10 seconds, the run SHALL get main's environment. `FORCE_COLOR=1` and `TERM=xterm-256color` SHALL be set. stdin SHALL be closed.

#### Scenario: A run sees the shell's environment and gets no input

- **WHEN** the app starts with `SHELL` set to a script that, called with `-ilc <command>`, sets `PI_RUN_MARK=from-shell` and runs the command, and the user runs the script `envcheck`, which prints `PI_RUN_MARK`, `FORCE_COLOR`, and `STDIN_CLOSED` once its stdin ends
- **THEN** the run succeeds and its output holds `from-shell`, `1` and `STDIN_CLOSED`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/project-runs.spec.ts -g "a run sees the shell's environment and gets no input"`

### Requirement: Run rows show each run's state

A run SHALL show as a row in its project's list, sorted with the threads by last activity, and in the time sections in time grouping. The row SHALL show the script name, the branch label, the elapsed time while running or the age once ended, and a mark: a spinner, a check, red with `Exit code <n>` in its tooltip, or grey when stopped. Its hover action SHALL be Stop while running and Archive once ended. Restore in the Archived section SHALL bring it back.

#### Scenario: Rows show running, succeeded, failed and stopped runs

- **WHEN** in a git project on branch `main` with the thread `Base thread`, the user runs `hello` (exits 0), `boom` (exits 3) and `serve`, then stops `serve`, archives `boom` and restores it, and switches the sidebar to time grouping
- **THEN** every run row shows the label `main` and sits above `Base thread`; `hello` shows the succeeded mark; `boom` shows the failed mark with the tooltip `Exit code 3`; while `serve` runs its row shows the spinner, an elapsed time in the form `<n>s` that changes, Stop and no Archive; after the stop it shows the stopped mark; the ended rows show the age `now` in their time field, still `now` 2 seconds later; after the archive `boom` is listed only in the Archived section, and after the restore it is back in the project list; in time grouping the run rows are listed in the Today section
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/project-runs.spec.ts -g "rows show running, succeeded, failed and stopped runs"`

### Requirement: The run view shows a run and its coloured output

Selecting a run row SHALL open the run view in the main area of that window and mark only that row selected. Selecting a thread SHALL leave it. The run view SHALL NOT be restored as the open view after a restart. Its header SHALL show the script name, the command, the state, the start time, the duration, the exit code or signal once ended, a spinner and the elapsed time while running, and Stop while running. Its body SHALL show the output with its ANSI colours in a read-only terminal view.

#### Scenario: Selecting a run row opens its output with colours

- **WHEN** the thread `Base thread` is selected and the user runs `hello`, which prints `RED_OUT` in red and exits 0, and then selects the `hello` row, and then selects `Base thread` again
- **THEN** the run view shows `hello`, the command `npm run hello`, the succeeded state, a start time, a duration and the exit code `0`; `RED_OUT` is drawn in the terminal's red; only the `hello` row is marked selected; selecting `Base thread` shows the thread again
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/project-runs.spec.ts -g "selecting a run row opens its output with colours"`

### Requirement: Stop ends the run's whole process group

Each script run SHALL start in its own process group. Stop, from the menu's Running section, the run row or the run view, SHALL send SIGTERM to the group, and SIGKILL to the group if any of its processes is alive 5 seconds later. A stopped run SHALL show as stopped, whatever its exit code. On Windows the app SHALL end the process tree instead.

#### Scenario: Stop from the menu, the row and the view ends the script and its child

- **WHEN** the user runs `serve`, which writes its own process id and the id of a child process it started, and stops it from the menu's Running section; runs it again and stops it from its row; runs it again, selects its row and, once the run view shows a spinner and an elapsed time in the form `<n>s` that changes, stops it from the run view
- **THEN** after each stop both processes are gone and the run's row shows the stopped mark
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/project-runs.spec.ts -g "stop from the menu, the row and the view ends the script and its child"`

#### Scenario: A process that ignores SIGTERM is killed after the grace time

- **WHEN** a run owner with a stop grace time shortened to 300 ms stops a run whose script and child process both ignore SIGTERM
- **THEN** both processes are still alive 150 ms after the stop and both are gone 1500 ms after it; the run is stopped with the signal `SIGKILL`; and the owner's default grace time is 5000 ms
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/script-run-owner.spec.ts --grep "a process that ignores sigterm is killed after the grace time"`

### Requirement: Runs outlive windows and agent runtimes

Script runs SHALL be owned by Electron main, outside every pi runtime process. Closing a window SHALL NOT end them. A runtime process that restarts, crashes or stops when idle SHALL NOT end them.

#### Scenario: A run keeps running after its window closes and every runtime crashes

- **WHEN** the user runs `serve`, opens a second window with the new window shortcut, closes the first window, and every pi runtime process of the app is killed with SIGKILL (at least one runs)
- **THEN** 2 seconds later both processes of `serve` are still alive and the second window shows the `serve` row as running
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/project-runs.spec.ts -g "a run keeps running after its window closes and every runtime crashes"`

### Requirement: Quitting with active runs asks first

When the app is asked to quit with active runs, it SHALL first ask `<N> runs are still running. Quit and stop them?` (`1 run is still running. Quit and stop it?` for one run) with Quit and Cancel. Cancel SHALL keep the app and the runs, and open a window when none is open. Quit SHALL stop every active run as Stop does, then quit. After the next start such a run SHALL show `Stopped (app quit)`.

#### Scenario: Quit asks, Cancel keeps the run, Quit stops it

- **WHEN** the user runs `serve`, the app is asked to quit and the prompt is answered Cancel, then the app's only window is closed (in test mode this asks the app to quit) and the prompt is answered Cancel, then the app is asked to quit again and the prompt is answered Quit, and the app is started again on the same user data folder
- **THEN** all three prompts read `1 run is still running. Quit and stop it?`; after each Cancel the app and both processes of `serve` are still running, and after the second Cancel a new window is open; after Quit the app exits and both processes are gone; after the restart the `serve` row shows `Stopped (app quit)`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/project-runs.spec.ts -g "quit asks, cancel keeps the run, quit stops it"`

### Requirement: A run that ends by itself notifies

When a script run ends by itself, the app SHALL send a desktop notification through its notification manager, titled with the project name, with the body `<script> succeeded in <duration>` or `<script> failed (exit <code>)`. A run that the user stopped SHALL send none.

#### Scenario: Success and failure notify, a stop does not

- **WHEN** the user runs `hello` (exits 0) and `boom` (exits 3), then runs and stops `serve`
- **THEN** the notification log holds, titled with the project name, one entry for `hello` whose body matches `hello succeeded in <duration>`, one for `boom` with the body `boom failed (exit 3)`, and none for `serve`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/project-runs.spec.ts -g "success and failure notify, a stop does not"`

### Requirement: Finished runs keep their output and result after a restart

The app SHALL save each run's record in `runs.json` in its user data folder, following the atomic-write rules, and its output in `runs/<run id>.log`, capped at about 5 MB with the oldest output dropped first. It SHALL keep the newest 50 runs per project, never drop an active run, and delete the log of a dropped run. A run still saved as running when the app starts SHALL show `Stopped (app quit)`. After a restart a finished run SHALL show its result and its output.

#### Scenario: Output and result are shown after a restart

- **WHEN** the thread `Base thread` is selected, the user runs `hello` (prints `RED_OUT` in red, exits 0) and `boom` (exits 3), selects the `hello` row so that the run view is open, and the app is quit and started again on the same user data folder
- **THEN** after the restart no run view is shown, the `Base thread` thread is shown and its row is the only selected row; the `hello` row shows the succeeded mark and the `boom` row the failed mark with `Exit code 3`; selecting `hello` shows `RED_OUT` in red and the exit code `0`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/project-runs.spec.ts -g "output and result are shown after a restart"`

#### Scenario: Saved runs and logs are bounded

- **WHEN** the newest-runs rule is applied to 55 finished runs of project A, 3 finished runs of project B and one active run of project A that started before all of them; and a run owner loads a saved file with 53 finished runs of project A, each with a log file, and one newer run of project A saved as running; and a run owner with the log cap shortened to 1000 bytes runs a script that prints 5000 bytes in numbered lines
- **THEN** the rule keeps A's active run, A's 49 newest finished runs and B's 3 runs; the loading owner keeps A's 50 newest runs, deletes the log files of the 4 oldest, and shows the run saved as running as stopped with the reason app quit; the log file is at most 1000 bytes and ends with the last line printed; and the default log cap is 5 MiB
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/script-run-owner.spec.ts --grep "saved runs and logs are bounded"`

### Requirement: The Run button is disabled when the project has no scripts

When a project has no scripts, its Run button SHALL be disabled with the tooltip `No scripts found in package.json or Makefile`. The sidebar SHALL check for scripts when it shows the project and again when the app window gets focus.

#### Scenario: A project without scripts has a disabled Run button until a script appears

- **WHEN** a project with no `package.json` and no `Makefile` is open and the pointer is away from its header; then a `package.json` with the script `hello` is written to the project folder and the app window gets focus
- **THEN** before the write, the button labelled `Run a script in <project>` is shown with the shared disabled opacity `0.45` (not `0`), is disabled, and has the tooltip `No scripts found in package.json or Makefile`; after the focus, the button is enabled with computed opacity `1`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/project-runs.spec.ts -g "a project without scripts has a disabled run button until a script appears"`
