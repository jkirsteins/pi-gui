## ADDED Requirements

### Requirement: Projects carry the header offers of the desktop sidebar

Each projected project SHALL have `offers_run` true when it is a primary project, as the sidebar shows the Run button only there. It SHALL have `offers_remove_worktree` true when a worktree record's `linkedWorkspaceId` is the project's id, as the sidebar offers Remove worktree only then. Main SHALL find that record with one function in `apps/desktop/contracts/`, shared with the header action handler.

#### Scenario: Projects say which header actions the sidebar offers

- **WHEN** the projection is built from a state with the primary project P1, whose worktree record "wt0" is linked to the worktree workspace "P1-wt" of P1, and the worktree workspace W of the project "R", which is not in the app, with a worktree record "wt1" in `worktreesByWorkspace["R"]` whose `rootWorkspaceId` is "R" and whose `linkedWorkspaceId` is "W"
- **THEN** the projects are P1 and W
- **AND** P1 has `offers_run` true and no `offers_remove_worktree`
- **AND** W has `offers_remove_worktree` true and no `offers_run`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "projects say which header actions the sidebar offers"`

### Requirement: Phone header actions are checked like window requests and run the sidebar's actions

Main SHALL check each `project_command` with a validator in `request-validation.ts` and answer each whose id has 1 to 128 characters with one `command_result`. Each header action SHALL call the store action the sidebar menu calls, with the sidebar's input, inside the window action queue and an action error scope. The action's recorded error or rejection SHALL answer `ok` false with it. An invalid command SHALL answer `ok` false and call nothing.

#### Scenario: Phone header actions run the sidebar's actions, and invalid ones change nothing

- **WHEN** the project command handler gets the state of the previous scenario and a fake host that records each store call and whether it ran inside the host's `runAction`, whose `runAction` runs the action inside `withActionErrorScope`
- **AND** it gets, for P1, `rename` with the name "New name", `hide_icon`, `detect_icon` and `remove`, and for W `remove_worktree`
- **THEN** each gets one `command_result` with its id and `ok` true
- **AND** the fake records, in order, `renameWorkspace("P1", "New name")`, `hideWorkspaceIcon("P1")`, `detectWorkspaceIcon("P1")`, `removeWorkspace("P1")` and `removeWorktree({ workspaceId: "R", worktreeId: "wt1" })`, each inside `runAction`
- **WHEN** the fake's `renameWorkspace` calls `recordActionError("Workspace name cannot be empty.")` and returns the state, and the handler gets `rename` `"  "` for P1
- **AND** the fake's `removeWorkspace` rejects with the error "disk full", and the handler gets `remove` for P1
- **THEN** they get `ok` false with the errors "Workspace name cannot be empty." and "disk full"
- **WHEN** it gets `hide_icon` for the unknown project "nope", `remove_worktree` for P1, `rename` for P1 with a number as the name, the action type `open_folder` for P1, a `hide_icon` with no project, a `hide_icon` for "nope" with an id of 128 four-byte characters, a command with no id, and one with an id of 129 characters
- **THEN** each one except the last two gets one `command_result` with its id, `ok` false and a non-empty error, and the errors of the named cases are "Unknown project", "This project has no worktree to remove" and "Unknown project"
- **AND** the last two get no answer, every answer is at most 65519 bytes as UTF-8 JSON, and the fake records no further call
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projects.spec.ts -g "phone header actions run the sidebar's actions, and invalid ones change nothing"`

### Requirement: The phone lists scripts, starts them and stops runs through the Run menu's paths

A `scripts_request` SHALL get one `scripts` answer: for a primary project, the folder, branch and script groups from the store's list, each script with its running run, cut to fit 32768 bytes; otherwise an error. `run_script` and `stop_run` SHALL take the store's start and stop paths, and a start SHALL answer with the run's id. A run that is not the project's, and a project that is not primary, SHALL be refused.

#### Scenario: Script lists, starts and stops take the Run menu's paths

- **WHEN** the handlers get the state of the first scenario plus the primary project P2, where `state.scriptRuns` has the running run "run-a" of the script "root:dev" in P1 and the succeeded run "run-old" of "root:build" in P1, and a fake host whose `listProjectScripts("P1")` returns the folder "pi-gui", the branch "main", the group "package.json" with "root:build" ("build", "tsc -b") and "root:dev" ("dev", "vite") and the group "Makefile" with "make:test" ("test", "make test")
- **AND** they get `scripts_request` for P1, W and "nope"
- **THEN** P1's answer is `scripts` with project "P1", folder "pi-gui", branch "main" and those groups in order, where "root:dev" has run "run-a" and the other scripts have no run
- **AND** W's answer has the error "Scripts can only run in a project folder" and "nope"'s has "Unknown project", both with no groups, and the fake's `listProjectScripts` was called only for P1
- **WHEN** `listProjectScripts("P1")` instead returns one group whose label and 500 script names are each 200 four-byte characters and whose commands are each 400 characters
- **THEN** the answer's label and names have 120 characters, its commands 200, its scripts are the first scripts in order, and it is at most 32768 bytes as UTF-8 JSON
- **WHEN** the fake's start returns "run-b" and the handler gets `run_script` "root:build" for P1; and the fake's start then rejects with the error "build is already running in pi-gui" and it gets the same command again
- **THEN** the first gets `ok` true with run "run-b" and the second `ok` false with "build is already running in pi-gui", and the fake records two starts of "root:build" in P1
- **WHEN** the handler gets `stop_run` "run-a" for P1, `stop_run` "run-a" for P2, `stop_run` "nope" for P1, and `run_script` "root:dev" and `stop_run` "run-a" for W
- **THEN** the first gets `ok` true and the fake records one stop of "run-a"
- **AND** the next two get `ok` false with "Unknown run", the last two get `ok` false with "Scripts can only run in a project folder", and the fake records no further start or stop
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projects.spec.ts -g "script lists, starts and stops take the run menu's paths"`

### Requirement: The phone follows one run's output, paced under the relay's frame limit

A `watch_run` SHALL get the run's header and the end of its output that fits, then its new output, each piece once. Each `run_output` SHALL wait until 250 ms after the last one, also when the watch changed. New output that does not fit SHALL replace the phone's output with its end. A header change SHALL be sent. An unknown run SHALL get `run_missing`. A new watch, a watch of no run and the end of the view SHALL end the watch. Every message SHALL be at most 65519 bytes as UTF-8 JSON.

#### Scenario: A watched run's output reaches the phone once, paced and within the limit

- **WHEN** a run watcher with a fake clock and a fake host has the running run "run-a" of the script "dev" with argv `["pnpm", "run", "dev"]` and the running run "run-c" of the script "serve" in its state, and the phone sends `watch_run` "run-a" at 0 ms
- **AND** the host holds the output read until 10 ms; at 5 ms the chunks `{ runId: "run-a", start: 0, data: "line 1\nline 2\n" }` and `{ runId: "run-b", start: 0, data: "other" }` arrive; and the read then resolves with the text "line 1\n" and the end 7
- **THEN** nothing is sent before 10 ms, and at 10 ms one `run_output` is sent with run "run-a", name "dev", command "pnpm run dev", state `running`, no end label, text "line 1\n" and `replace` true
- **AND** nothing is sent between 11 ms and 259 ms, and at 260 ms one `run_output` is sent with the text "line 2\n" and `replace` false
- **WHEN** the chunk `{ start: 14, data: "a" }` arrives at 300 ms and `{ start: 15, data: "b" }` at 400 ms
- **THEN** nothing is sent between 261 ms and 509 ms, and at 510 ms one `run_output` is sent with the text "ab" and `replace` false
- **WHEN** at 600 ms a chunk arrives whose data is 200000 escape characters followed by "END"
- **THEN** at 760 ms one `run_output` is sent with `replace` true whose text ends with "END"
- **WHEN** at 1100 ms the run's record becomes failed with exit code 3 and the state is emitted
- **THEN** at 1100 ms one `run_output` is sent with state `failed`, the end label "Exit code 3", text "" and `replace` false
- **WHEN** the phone sends `watch_run` "run-c" at 1150 ms and its read resolves at once with the text "c\n" and the end 2
- **THEN** nothing is sent between 1150 ms and 1349 ms, and at 1350 ms one `run_output` is sent for "run-c" with the text "c\n" and `replace` true
- **WHEN** the phone sends `watch_run` with no run at 1400 ms and a chunk for "run-c" arrives at 1500 ms
- **THEN** nothing is sent between 1400 ms and 2000 ms
- **WHEN** the phone sends `watch_run` "gone" at 2000 ms
- **THEN** one `run_missing` for "gone" is sent at 2000 ms
- **WHEN** the phone sends `watch_run` "run-a" again, the read resolves, a chunk arrives, and the watcher is disposed before the next send is due
- **THEN** only the `run_output` with `replace` true is sent, and nothing after the dispose
- **AND** every message the watcher sent is at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-run-watch.spec.ts -g "a watched run's output reaches the phone once, paced and within the limit"`
