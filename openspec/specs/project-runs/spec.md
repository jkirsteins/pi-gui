# project-runs Specification

## Purpose

Lets the user run a project's own scripts from the sidebar without an agent: find the scripts of the project folder, start one, watch its output, stop it, and keep its result. A **script run** (a run) belongs to no thread. It is not a thread's agent run.

## Requirements

### Requirement: The Run menu lists the scripts of the project folder

The app SHALL list the scripts of the root `package.json`, then those of each named package in `pnpm-workspace.yaml`, then the targets of the root `Makefile`. Each script SHALL show its name and its command as the file has it, and each target `make <target>`. A workspace folder without a `package.json` SHALL add nothing. A changed file SHALL show the next time the scripts are listed.

#### Scenario: A project has all three sources

- **WHEN** a project folder has root scripts, workspace packages with scripts and a `Makefile`
- **THEN** the list holds the root scripts, then the scripts of each package, then the targets

#### Scenario: A script is added

- **WHEN** a script is added to a listed file and the scripts are listed again
- **THEN** the new script is in the list

### Requirement: Makefile targets come from simple rule lines

The app SHALL list every target that a simple rule line names, also when one line names several. Variable assignments, recipe lines, pattern rules and names that start with a dot SHALL NOT be listed.

#### Scenario: A Makefile has more than simple rules

- **WHEN** a `Makefile` has simple rules, a variable assignment that uses `:=`, a recipe line with a colon, a pattern rule and `.PHONY`
- **THEN** only the targets of the simple rules are listed

### Requirement: A script runs with its project's tool

Root scripts SHALL run with pnpm when the `packageManager` field names pnpm or `pnpm-lock.yaml` exists, else with npm. Workspace scripts SHALL run with `pnpm --filter <name>`, and targets with `make`.

#### Scenario: The folder says it uses pnpm

- **WHEN** `packageManager` names pnpm, or only `pnpm-lock.yaml` is there
- **THEN** a root script runs with pnpm

#### Scenario: Nothing says pnpm

- **WHEN** neither sign of pnpm is there
- **THEN** a root script runs with npm

### Requirement: The project header has a Run button

Every primary project's header row SHALL have a Run button left of `+`, labelled `Run a script in <project>` and always visible like `+` and `...`.

#### Scenario: The pointer is away

- **WHEN** a project with scripts is not hovered or focused and its menu is closed
- **THEN** the Run button is visible and enabled

### Requirement: The Run menu shows the scripts in groups

The menu SHALL show `Runs in <folder name> on <branch>`, a search field, and the sections Running, Pinned and All scripts. All scripts SHALL have one group per source, named `package.json`, the package's name, or `Makefile`. Without scripts the menu SHALL show `No scripts found in package.json or Makefile`.

#### Scenario: A project has all three sources

- **WHEN** a project has scripts in its root, in its packages and in its `Makefile`, and the user opens the menu
- **THEN** All scripts has a group for the root, one for each of those packages and one for the `Makefile`

### Requirement: The Run menu searches names and commands

The search field SHALL leave only the scripts whose name or command contains the typed text.

#### Scenario: The user searches

- **WHEN** the user types in the search field
- **THEN** only the matching scripts stay

### Requirement: Pinned scripts are remembered

Pins SHALL be saved per project in pi-gui's user data folder and survive a restart. The project folder SHALL get no new file.

#### Scenario: The app restarts

- **WHEN** the user pins a script and restarts the app
- **THEN** the Pinned section still lists it

### Requirement: An active script cannot start twice in a project

While a script has an active run in a project, the menu SHALL list the run under Running with its elapsed time and Stop, and show Stop and Show instead of Run for it in Pinned and All scripts. Show SHALL select the run. A request to start it again in that project SHALL be refused with an error that says it is already running.

#### Scenario: The user opens the menu during a run

- **WHEN** a script has an active run
- **THEN** it offers Stop and Show, not Run

#### Scenario: A start is requested again

- **WHEN** a start of the running script is requested
- **THEN** it is refused and one run stays active

### Requirement: Choosing a script starts a script run in the project folder

Run SHALL start the script with the project folder as the working folder and SHALL NOT change the selection. A run row SHALL appear under the project.

#### Scenario: A script is started

- **WHEN** the user chooses Run
- **THEN** the script runs in the project folder, the selected thread stays, and a row appears

### Requirement: A run needs no git command

pi-gui SHALL run no git command for a run. The branch label SHALL be read from the `HEAD` file of the nearest `.git` at or above the project folder.

#### Scenario: The project is a subfolder of a repository

- **WHEN** the project folder has no `.git` of its own
- **THEN** the run shows the branch of the repository above it

### Requirement: A run gets the integrated terminal's environment and no input

A run SHALL get the environment that the integrated terminal's shell (the shell setting, else `SHELL`, else the platform default) reports as a login and interactive shell, with `FORCE_COLOR=1` and `TERM=xterm-256color`. stdin SHALL be closed.

#### Scenario: A script reads the environment and input

- **WHEN** the shell's startup sets a variable and the script reads its stdin
- **THEN** the script sees the variable and its input ends at once

### Requirement: A failed environment read falls back

When reading the shell environment fails or takes more than 10 seconds, the run SHALL get main's environment.

#### Scenario: The shell hangs

- **WHEN** the shell does not answer in time
- **THEN** the run starts with main's environment

### Requirement: A run has a row under its project

A run SHALL show as a row in its project's list, sorted with the threads by last activity, and in the time sections in time grouping.

#### Scenario: Time grouping

- **WHEN** the user switches to time grouping
- **THEN** run rows are in the time sections

### Requirement: Run rows show each run's state

A row SHALL show the script name, the branch label, the elapsed time while running or the age once ended, and a mark: a spinner, a check, red with `Exit code <n>` in its tooltip, or grey when stopped.

#### Scenario: A run is active

- **WHEN** a run is active
- **THEN** its row shows a spinner and the elapsed time

#### Scenario: A run has ended

- **WHEN** a run succeeds, fails or is stopped
- **THEN** its row shows that mark and its age

### Requirement: A run row offers Stop or Archive

A row's hover action SHALL be Stop while running and Archive once ended. Restore in the Archived section SHALL bring the run back.

#### Scenario: A run is archived and restored

- **WHEN** the user archives an ended run and restores it
- **THEN** it leaves the project list for the Archived section and comes back

### Requirement: Selecting a run opens the run view

Selecting a run row SHALL open the run view in the main area of that window and mark only that row selected. Selecting a thread SHALL leave it. The run view SHALL NOT be restored as the open view after a restart.

#### Scenario: The user switches between a run and a thread

- **WHEN** the user selects a run row and then a thread
- **THEN** the run view opens and then the thread shows again

#### Scenario: The app restarts on a run view

- **WHEN** the app restarts while a run view is open
- **THEN** the thread selected before it shows

### Requirement: The run view shows a run and its coloured output

The header SHALL show the script name, command, state, start time, duration, and the exit code or signal once ended; while running, a spinner, the elapsed time and Stop. The body SHALL show the output with its ANSI colours in a read-only terminal view.

#### Scenario: The user opens an ended run

- **WHEN** a run that printed coloured text has ended
- **THEN** the view shows its result and the coloured output

### Requirement: Stop ends the run's whole process group

Each run SHALL start in its own process group. Stop, from the menu, the row or the run view, SHALL send SIGTERM to the group, and SIGKILL if any of its processes is alive 5 seconds later. A stopped run SHALL show as stopped, whatever its exit code. On Windows the app SHALL end the process tree instead.

#### Scenario: A script has a child process

- **WHEN** the user stops the run
- **THEN** both processes end and the row shows stopped

#### Scenario: A process ignores SIGTERM

- **WHEN** it is still alive after the grace time
- **THEN** it is killed with SIGKILL and the run shows stopped

### Requirement: Runs outlive windows and agent runtimes

Script runs SHALL be owned by Electron main, outside every pi runtime process. Closing a window, and a runtime process that restarts, crashes or stops when idle, SHALL NOT end them.

#### Scenario: The window closes and runtimes crash

- **WHEN** a run's window is closed while another is open and every pi runtime process dies
- **THEN** the run goes on and the other window shows it running

### Requirement: Quitting with active runs asks first

When the app is asked to quit with active runs, it SHALL first ask `<N> runs are still running. Quit and stop them?` (`1 run is still running. Quit and stop it?` for one) with Quit and Cancel.

#### Scenario: Cancel

- **WHEN** the user picks Cancel
- **THEN** the app and the runs stay, and a window opens when none is open

#### Scenario: Quit

- **WHEN** the user picks Quit
- **THEN** every active run is stopped as Stop does, then the app quits

### Requirement: A run that ends by itself notifies

When a run ends by itself, the app SHALL send a desktop notification through its notification manager, titled with the project name, with the body `<script> succeeded in <duration>` or `<script> failed (exit <code>)`.

#### Scenario: A run succeeds or fails

- **WHEN** a script ends on its own
- **THEN** one notification says how

#### Scenario: The user stops a run

- **WHEN** the run was stopped
- **THEN** no notification is sent

### Requirement: Finished runs keep their output and result after a restart

The app SHALL save each run's record in `runs.json` in its user data folder, following the atomic-write rules, and its output in `runs/<run id>.log`. After a restart a finished run SHALL show its result and output. A run still saved without an end when the app starts SHALL show `Stopped (app quit)`.

#### Scenario: The app restarts

- **WHEN** the app restarts after runs have ended
- **THEN** each row shows how its run ended, and its output can be read

#### Scenario: A run was cut off

- **WHEN** a run was active when the app quit
- **THEN** it shows `Stopped (app quit)`

### Requirement: Saved runs and logs are bounded

A log SHALL be capped at about 5 MB, dropping the oldest output first. The app SHALL keep 50 runs per project: every active run, then the newest finished ones. It SHALL never drop an active run, and delete the log of a dropped run.

#### Scenario: A long output

- **WHEN** a script prints more than the cap
- **THEN** the log holds the newest output

#### Scenario: A project has many runs

- **WHEN** a project has more than 50 runs
- **THEN** the oldest finished ones and their logs go, and active runs stay

### Requirement: The Run button is disabled when the project has no scripts

When a project has no scripts, its Run button SHALL be shown disabled with the tooltip `No scripts found in package.json or Makefile`. The sidebar SHALL check for scripts when it shows the project and again when the app window gets focus.

#### Scenario: A script appears

- **WHEN** a script file is added to such a project and the window gets focus
- **THEN** the button is enabled
