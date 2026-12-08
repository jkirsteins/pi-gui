# Proposal

## Why

Backlog.md tasks drive every lifecycle task in pi-gui, but the app has no way to look at them: the user has to ask an agent or open the files by hand to see what is in the backlog, what is in progress, and what a task's comments say. A small read-only viewer inside the app, with a way to start a thread from a task, closes that gap. The layout was agreed from prototype screenshots on 2026-12-06.

## What Changes

- A new "Backlog" item in the sidebar navigation opens a Backlog view in the main pane. The item is shown only when at least one registered repository has a Backlog.md backlog.
- The Backlog view shows one repository's backlog at a time, chosen with a repository picker next to the title. A worktree counts as its repository: its tasks are read from the repository's primary checkout.
- Two layouts with a list/board toggle: a list grouped by status (or by priority or milestone, or not grouped), and a board with one column per status. List rows mark tasks held up by an unfinished dependency with "Blocked".
- Search, sort (manual order, priority, recently updated, newest, ID) and a "show done tasks" switch. Done tasks are hidden by default.
- A detail panel for the selected task: status, priority, type, milestone, labels, dependencies (each opens that task), dates, linked threads, and the rendered description, acceptance criteria, implementation plan and notes, final summary, comments and references. Read-only.
- "Start thread" opens New thread for the task's repository with the composer filled in as "Pick up <ID>: <title>", without sending. A task whose ID appears in existing thread titles lists those threads and offers "Open thread".
- Entry points to a task: clicking the task ID under a thread's title in the sidebar, and a task chip in the top bar of a thread whose title carries a task ID.
- Task data comes from the Backlog.md CLI's versioned JSON output, read in the main process and refreshed when files under the repository's `backlog/` folder change.

Out of scope (later): editing tasks from the viewer, drag and drop, the Filter menu, a hover card on task IDs, command palette and workspace-menu entries, drafts and archived tasks, and a merged view of all repositories (TASK-173).

## Capabilities

### New Capabilities

- `backlog-viewer`: the Backlog view - which repositories it offers, how it reads tasks, the list and board layouts, sorting and grouping, the task detail panel, starting or opening a thread from a task, and the top-bar task chip.

### Modified Capabilities

- `sidebar-backlog-task`: the task ID shown under a thread's title becomes a control that opens that task in the Backlog view.

## Impact

- `apps/desktop/electron/`: a new main-only backlog reader (runs the `backlog` CLI with an argument array, watches `backlog/`), new validated IPC requests and a change event.
- `apps/desktop/contracts/`: browser-safe types for repositories, task summaries and task details; a new `"backlog"` app view.
- `apps/desktop/src/`: a new `features/backlog/` view (list, board, detail, toolbar, repo picker), a sidebar navigation item, a clickable task ID in the sidebar row, a top-bar chip, and a prefilled New thread entry.
- Tests: unit specs for the view model and CLI output parsing, and a core Electron spec that uses a fake `backlog` executable on PATH serving JSON captured from the real CLI.
- Runtime dependency: the `backlog` CLI must be on PATH (the lifecycle plugin already needs it). Without it the view shows how to install it; nothing else in the app changes.
