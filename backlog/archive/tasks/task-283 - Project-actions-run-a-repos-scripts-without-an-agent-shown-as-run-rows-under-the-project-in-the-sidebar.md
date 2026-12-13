---
id: TASK-283
title: >-
  Project actions: run a repo's scripts without an agent, shown as run rows
  under the project in the sidebar
status: Done
assignee: []
created_date: '2026-12-09T20:29:14Z'
updated_date: '2026-12-10T04:54:32Z'
labels:
  - desktop
  - ux
  - actions
  - runtime
dependencies: []
references:
  - apps/desktop/src/features/threads/sidebar.tsx
  - apps/desktop/src/features/threads/thread-groups.ts
  - apps/desktop/src/styles/sidebar.css
  - apps/desktop/contracts/desktop-state.ts
  - apps/desktop/electron/platform/terminal-service.ts
  - apps/desktop/src/features/workbench/terminal-panel.tsx
  - apps/desktop/electron/platform/notification-manager.ts
  - apps/desktop/electron/mcp/shared-mcp-servers.ts
  - TASK-250
  - TASK-244.1
priority: high
type: feature
ordinal: 292000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why

Decided by the user on 2026-12-09 in a UI/UX exploration thread.

Today the only way to rebuild pi-gui, start a dev server, or run any other fixed command without typing it into a terminal is to ask an agent thread. That spends an expensive LLM turn on work that needs no judgement. The user wants deterministic, non-AI actions in the UI: pick a script, run it, see that it is running, read its output, and stop it.

Two kinds of run must both work:
- One-shot runs (a build, a package + re-sign). They need a progress indicator. They end by themselves and report how they ended (exit code, output).
- Long-running runs (a dev server). They need to stay visible while they run and be easy to stop.

**Scope split (user, 2026-12-09):** this task covers runs in the project's primary checkout only. Runs in a thread's worktree (entry point, nesting under the thread, ending with the thread or worktree) moved to TASK-284, to revisit later.

## Decisions (user, 2026-12-09)

1. **Actions are discovered scripts only.** There are no hand-defined actions and no actions file. A multi-step action (for example pi-gui's `package:dir` followed by `ditto ... ~/Downloads/pi-gui.app`) becomes a script in the repo first.
2. **The entry point runs in the primary checkout on its default branch**, never in a worktree. For pi-gui that is `~/Projects/pi-gui` on `jk`, not `main`.
3. **Worktree runs are TASK-284**, not this task. This task keeps the data model ready for them: each run record stores its checkout folder and an optional owning thread (always empty in this task), and the run owner can start a run in any folder.
4. **The entry point is the project header in the sidebar.** It gets an extra right-aligned Run button next to the existing `+` (new thread) and `...` (workspace menu) buttons.
5. **Runs are a new kind of sidebar item, nested under the project like threads.** Selecting one opens its streamed output in the main area. Tailored views for structured output may come later. The view must be chosen per run so they can be added.
6. **pi-gui never touches git for a run.** No fetch, no pull, no branch switch. The run uses whatever the checkout has checked out. The branch name is shown for information only.

## UX specification

### Run button and menu in the project header

- Location: `.workspace-row__actions` in `apps/desktop/src/features/threads/sidebar.tsx`. The button goes to the left of the `+` button and uses the same `icon-button workspace-row__action-button` styling and play icon. It has `aria-label="Run a script in <project>"`.
- Like the other row actions, it shows on hover or focus. When the project has at least one active run, it stays visible with a spinner and the count of active runs, so a running dev server is visible without hovering.
- Clicking it opens a menu anchored to the button, styled like `.workspace-menu`:
  - Header line: `Runs in <primary checkout folder name> on <branch>` (the branch currently checked out, read-only).
  - **Running**: this project's active runs, each with script name, elapsed time and a Stop button. Clicking the row selects the run's sidebar row.
  - **Pinned**: scripts the user pinned for this project, each with Run. A pin toggle shows on hover.
  - **All scripts**: every discovered script, with a search field at the top (pi-gui's root `package.json` alone has about 40). Grouped by source: root `package.json`, each workspace package by name, `Makefile`. Each row shows the script name and, dimmed, the command it runs.
  - Empty state: "No scripts found in package.json or Makefile".
- A script already active in the same checkout shows Stop and Show instead of Run, so two copies of the same dev server cannot start by accident.
- Pins are stored per project in pi-gui's own UI state, never in the repo.

### Run rows in the sidebar

- A run row is a new entry type in the project's thread list (today `ThreadListEntry` in `thread-groups.ts` holds only sessions). It sorts with the threads by recency, using last activity (start or end time).
- Runs nest directly under the project.
- Row content: a terminal-style icon in place of the status dot, the script name, a checkout label (the branch, for example `jk`) and the elapsed time while running or the age once finished, like the thread rows.
- State mark: running (spinner), succeeded (check), failed (red, exit code in the tooltip), stopped by the user (grey).
- Row actions on hover: Stop while active, Run again when finished, Archive (same behaviour as archiving a thread: hidden, restorable).

### Run view (main area)

- Selecting a run row opens a new main-area view of kind "run". This is a new selection kind next to a thread, not a side panel tool.
- Header: script name, the exact command, folder, branch, state, start time, duration, and exit code or signal when finished. Buttons: Stop (active), Run again (finished), Copy output, Open folder.
- Body: the streamed output in a read-only xterm view (ANSI colours kept, follows the end unless the user scrolls up, with a "Jump to end" button). Reuse the xterm setup and theme from `terminal-panel.tsx` / `terminal-theme.ts`.
- When the output contains a `http://localhost:<port>` or `http://127.0.0.1:<port>` address, the header shows an Open button for the first such address (it opens in the default browser).
- Extension point for later: the run view picks its body by a "view type" chosen when the run starts. v1 has only the raw output type. Later types (for example test results, build steps, dev server status) can parse structured output and add interactions. Design the selection so a new type is added in one place.

### Progress and completion

- An active run always shows a spinner and the elapsed time (row and view).
- If the same script in the same checkout has succeeded before, the view header also shows a progress bar estimated from the last successful duration, capped at 95% until the run ends. No estimate exists for a first run.
- On exit, a desktop notification (through the existing notification manager) says `<script> succeeded in <duration>` or `<script> failed (exit <code>)`. Clicking it selects the run.
- A long-running script (a dev server) needs no separate mode. It is a run that has not exited yet.

## Behaviour

- **Discovery**
  - `package.json` scripts at the checkout root, plus each workspace package's scripts (pnpm `pnpm-workspace.yaml`, or the npm/yarn `workspaces` field).
  - The package manager comes from `packageManager` or the lockfile (pnpm, npm, yarn, bun). A root script runs as `<pm> run <name>`. A workspace package script runs as `pnpm --filter <name> run <script>` (or the equivalent) from the root.
  - `Makefile` targets from simple `name:` rule lines at the root: no pattern rules, no special targets such as `.PHONY`, no targets that start with `.`. They run as `make <target>`.
  - Discovery runs when the menu opens and is cached per checkout until the files change.
- **Environment**: the same shell environment and PATH as the integrated terminal (login shell resolution in `terminal-service.ts`). The working folder is the checkout root. stdin is closed in v1.
- **Process ownership**: runs are owned by Electron main (or a dedicated utility process), outside every pi runtime process, like the MCP hub. Agent runtime restarts, crashes and idle stops never end them, and closing a window does not end them. Each run starts in its own process group. Stop sends SIGTERM to the group, then SIGKILL after 5 s. On Windows use a tree kill.
- **Output storage**: the live output is kept in memory, bounded, for the view. It is also written to a log file under pi-gui's user data folder (`runs/<run id>.log`), capped at about 5 MB with the tail kept, so finished runs show their output after a restart.
- **Persistence**: run records (id, project, checkout path, optional owning thread, branch, script source and name, command, view type, start and end time, state, exit code or signal, log path, archived) are saved by a persistence owner following the existing atomic-write rules in `docs/architecture.md`. Keep the newest 50 runs per project. A run that was active when the app quit is shown as "Stopped (app quit)" after the restart.
- **Lifetime**
  - Quitting pi-gui while runs are active asks first (`N runs are still running. Quit and stop them?`), then stops them.
  - Runs end only when the user stops them or quits the app.
- **Git**: no git command is run for a run, and no branch check. A primary checkout that is not on its default branch is still used as is. The label shows the actual branch.

## Relation to other tasks

- **TASK-284** (worktree runs) adds runs in a thread's worktree: nesting under the thread and ending with the thread or worktree. It reuses this task's run owner, records, rows and view.
- **TASK-250** (managed background processes started by an agent through a tool) must reuse this task's run owner, run records, sidebar run rows and run view. An agent-started run is the same object with "started by <thread>" in its header. Build the owner here so TASK-250 only adds the tool.
- **TASK-244.1** (floating task summary card) hosts the worktree entry point that TASK-284 needs.

## Out of scope for this task

- Runs in a thread's worktree, their nesting under the thread, and their lifetime (TASK-284).
- Hand-defined or composite actions, and an actions config file (decision 1).
- Any git operation before a run (decision 6).
- Tailored structured-output views. Only the raw view ships. The extension point is in scope.
- Interactive input to a running script (stdin).
- Port management between parallel dev servers.
- Discovery for Cargo, Godot, Xcode and others. They can follow as further sources.
- Command palette entries for scripts. A possible follow-up.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The project header in the sidebar shows a Run button next to + and ...; its menu lists the primary checkout's package.json scripts (root and workspace packages) and Makefile targets, with search, and pinned scripts first
- [x] #2 Choosing a script in the menu starts it in the primary checkout's root folder with no git command run, and a run row appears nested under that project
- [x] #3 A run row shows the script name, checkout branch, state (running, succeeded, failed, stopped) and elapsed time or age; selecting it opens a main-area run view that streams the output with colours
- [x] #4 Stop, from the menu, the run row or the run view, ends the whole process group of the run (SIGTERM, then SIGKILL after 5 s) and the run shows as stopped
- [x] #5 A run keeps running when the window is closed or an agent runtime process restarts or crashes; quitting pi-gui with active runs asks first and then stops them
- [x] #6 When a run ends, a desktop notification reports success or the exit code, and the run's output and result are still shown after an app restart
- [x] #7 A script that is already active in the same checkout cannot be started a second time from the menu; the menu shows Stop and Show for it instead
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-09: the user cut TASK-283 to an MVP. Acceptance criterion 8 (view type) and these UX spec items moved to TASK-288: view types, progress bar, run view buttons other than Stop (open address, copy, open folder, jump to end), Run again, the always-visible Run button with the active count, yarn/bun and the `workspaces` field, opening the run from the notification, and the owning-thread field. Scripts in direct subfolders (the ~/Projects/prototypes layout) are skipped for now. OpenSpec change: project-actions.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #67 (merge commit befa4f14 on jk). Strict MVP: a Run button on the sidebar project header lists the primary checkout's package.json scripts (root and pnpm workspace packages) and Makefile targets, with search and pins. Runs are owned by Electron main and have rows in the sidebar, a run view with coloured output, and Stop (SIGTERM to the process group, SIGKILL after 5 s). They survive window close and runtime crashes. Quit asks first. A notification reports how a run ended, and runs are kept after a restart in bounded storage. pi-gui runs no git command for a run. OpenSpec capability: openspec/specs/project-runs. Follow-ups: TASK-284 (worktree runs), TASK-285 (orphans and removed projects), TASK-286 (Time grouping entry point), TASK-287 (Windows check), TASK-288 (post-MVP extras), TASK-289 (flaky sidebar-hierarchy test).
<!-- SECTION:FINAL_SUMMARY:END -->
