## Why

The iOS app's project header shows only the project icon and name. The desktop folder row can fold its threads, start a new thread in the project, run a project script, and offers a "..." menu: Edit name, Hide icon, Detect icon again, Remove worktree and Remove. The user wants the phone's sidebar to do what the desktop sidebar does, so they need not walk back to the Mac for these. This is part of the iOS companion epic (TASK-360). The user chose to continue without a backlog task.

## What Changes

- Protocol (new version 5):
  - `project_command` carries one header action for a project: rename, hide icon, detect icon, remove worktree, remove, run a script, stop a run. The desktop answers with the existing `command_result`, which gets an optional `run` (the id of a run it started).
  - `scripts_request` asks for a project's scripts. `scripts` answers with the folder, the branch, the script groups, and the id of each script's active run.
  - `watch_run` chooses the one run whose output the phone follows. `run_output` carries the run's header (name, command, state, end label) and new output text. `run_missing` says that a run is gone.
  - `Project` gets the optional fields `offers_run` (the header has a Run menu) and `offers_remove_worktree` (the "..." menu has Remove worktree).
- Desktop:
  - The projection sets `offers_run` for primary projects and `offers_remove_worktree` for a project with a linked worktree, as the desktop sidebar decides.
  - A phone header action is checked like a window request and runs the same desktop action as the sidebar: through the window action queue, with no window's view applied. The desktop's error for the action comes back in `command_result`.
  - A script list, a script start and a run stop from the phone take the same store paths as the Run menu.
  - The watched run's output goes to the phone as a tail and then as new text, paced so it stays well under the relay's frame rate limit.
- Phone core (`crates/pi-remote-core`):
  - Fold and unfold per project, kept on the phone in a new local preference store (a new `Prefs` effect). A folded project shows the count of its active threads. Folding never sends anything to the desktop.
  - "+" opens the New thread sheet with that project chosen.
  - The header's "..." menu sends one project command at a time per project, asks for confirmation before Remove worktree and Remove, and shows pending and the desktop's error.
  - The Run menu lists the project's scripts, starts one, shows Show and Stop for a running script, and opens the run view.
  - The run view shows the run's live output as plain text (ANSI escape codes removed, carriage returns applied), its state and end label, and can stop the run.
  - Header actions and the Run menu need an online, fresh session of version 5 or higher. Folding and "+" work as today's other phone features do.
- iOS: the project header gets fold, the folded count, "+", the Run button and the "..." menu, plus a rename prompt, a remove confirmation, a Run menu sheet and a run output sheet. The shell keeps the core's preference bytes in `UserDefaults`. Per the epic rule (no simulator UI tests), only one iOS scenario exists: "The app builds with a handler for every core effect" (ios-app). It proves that the app builds and that the shell has a handler for every core effect, `Prefs` included. Everything else on iOS is split as follows:
  - Rests on core state that a cargo scenario checks. The views only draw it, and the drawing is not checked:
    - fold state and the folded count: "Folding stays on the phone and survives a restart";
    - the project "+" choosing the sheet's project: ""+" chooses its project for the New thread sheet";
    - which menu items and Run button show, pending and errors: "Header actions send one command per project and show the desktop's answer";
    - the remove confirmation's text and its absence offline: "Removes ask first, and header actions need an online version 5 desktop";
    - the Run menu's content: "The Run menu lists scripts, starts one and opens its run";
    - the run output's text, state, Stop and missing notice: "The run view shows clean live output, stops the run and follows it after a reconnect".
  - Not covered by any scenario, left to the user's check on the TestFlight build: how all of this looks; that tapping each control sends the right core event; the rename prompt; the confirmation dialog's buttons; opening, closing and scrolling of both sheets; the New thread sheet starting on the core's project; and that the `UserDefaults` key `pi.prefs` keeps the bytes across app launches.

Not in this change: "Open folder" (it only opens Finder on the Mac); any change to the desktop sidebar, its thread rows or its Run menu; run rows in the phone's thread list; ANSI colours in the phone's run output; the Run menu's search, Pinned section and pinning; the folded project's amber or pulsing name; showing projects that have no thread in the phone's list.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-protocol`: version 5 with project commands, script lists and run output.
- `desktop-remote-api`: projects carry their header offers; phone header actions, script lists, script starts, run stops and run watching are checked and run through the desktop's own paths.
- `remote-client-core`: phone-only folding with a local preference store, "+" with the project chosen, the header menu with confirmation, the Run menu and the run view.
- `ios-app`: the project header controls and their sheets draw the core's view.

## Impact

- `crates/pi-remote-protocol`: `src/envelope.rs`, `src/lib.rs`, generated TypeScript and Swift, `README.md`, tests.
- `apps/desktop`: `contracts/` (a shared linked worktree lookup), `electron/remote/` (projection, a new project action handler, a new run watcher, phone view routing), `electron/ipc/request-validation.ts`, `electron/application/app-store.ts` (a script start that returns the run id), `electron/main.ts`, unit tests.
- `crates/pi-remote-core`: effects (new `Prefs` effect), app, view, mirror, connection, a new runs module, tests and generated Swift types.
- `apps/ios`: project header, a run menu sheet, a run output sheet, the `Prefs` effect in `CoreShell.swift`.
- Coordination: pull request #206 (TASK-360.48) changes `envelope.rs` and `phone-projection.ts` without a version change. This change takes the next protocol version after the base branch's highest.
