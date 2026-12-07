# Design

## Context

See proposal.md for why. Facts this design rests on, checked on 2026-12-06:

- Backlog.md 1.57.4 (`/opt/homebrew/bin/backlog`) prints versioned JSON: `backlog task list --json` returns `{schemaVersion: 1, kind: "task-list", tasks: [...]}` with every non-archived, non-draft task in one call (169 of 169 in this repo, no paging), each with id, title, status, type, priority, labels, milestone, dependencies, `isReady`, acceptance-criteria counts, ordinal, createdAt and updatedAt. `backlog task view <ID> --json` adds description, acceptanceCriteria (text, checked), implementationPlan, implementationNotes, finalSummary, comments (body, createdAt, author or null), references and readiness. Both take about 180 ms on this repo. `backlog config get statuses` prints `To Do, In Progress, Done`. Lowercase IDs are accepted; an unknown ID exits 1 with "Task TASK-9999 not found...".
- Every pi-gui worktree of this repo carries its own copy of `backlog/`, and those worktrees are registered as workspaces. The lifecycle plugin writes tasks only in the primary checkout (`BACKLOG_CWD` = primary in `plugins/lifecycle/extensions/lifecycle.ts`). A viewer that read a worktree's copy would show stale tasks.
- Main already prepends `/opt/homebrew/bin`, `/usr/local/bin`, `~/.npm-global/bin` and `~/.local/bin` to PATH (`apps/desktop/scripts/augment-path.cjs`), so a Dock-launched app finds a Homebrew or npm-global `backlog`. Tests can pin PATH with `PI_APP_TEST_EXACT_PATH=1`.
- `fs.watch(dir, {recursive: true})` on macOS reports writes and renames in `backlog/tasks/` (spike in /tmp/backlog-spike). Electron is 37.10.3; its Node supports recursive watch on Linux too, where PR CI runs the core lane.
- CI does not install the `backlog` CLI.
- `useNewThreadController` already exposes `openSurface` and `setPrompt`; the sidebar already parses task IDs from titles with `splitStageTitle`; the conversation's `message-markdown.tsx` uses react-markdown without raw HTML support.
- `--surface-overlay` is a translucent tint (alpha of the ink colour). The prototype's menus were unreadable with it; existing menus use opaque surfaces.

## Goals / Non-Goals

Goals: a fast, read-only viewer that stays correct while agents edit the backlog, and that never runs anything but the `backlog` binary with fixed arguments.

Non-goals: writing to the backlog, parsing Backlog.md files ourselves, cross-repository views, Windows-specific checks beyond what core CI covers.

## Decisions

1. **Read through the CLI's JSON, not the files.** The JSON is versioned and is the format Backlog.md promises to keep stable; parsing the Markdown files would reimplement Backlog.md and drift with its versions. Refuse any `schemaVersion` other than 1 with a visible message. Alternative rejected: a Markdown parser in main (more code, silent drift).

2. **Main-process owner, narrow IPC.** A new platform adapter under `apps/desktop/electron/platform/backlog/` runs `backlog` with `execFile` and an argument array (no shell), `cwd` = the repository's primary checkout path, a 10-second timeout and a size cap on output. IPC requests take a repository workspace ID and, for detail, a task ID; main resolves the path from its own registered workspaces (never from the renderer) and checks the task ID against `^[A-Za-z][A-Za-z0-9]*-\d+(\.\d+)*$`. Requests register through the existing validated IPC registration. "Missing CLI" is `ENOENT` from `execFile`; any other non-zero exit returns stderr (trimmed, capped) as the error text.

3. **Repository = root workspace.** The list of repositories is the registered workspaces that are not worktrees (`kind` / `rootWorkspaceId`). A worktree maps to its `rootWorkspaceId`. Backlog presence is the same three config paths the lifecycle plugin checks (`hasBacklog` in `plugins/lifecycle/src/backlog.ts`), checked in the primary checkout when the repository list is requested and when workspaces change. The picker's counts come from each repository's task list, loaded when the picker opens and cached until that repository's watcher fires.

4. **Refresh by watching `backlog/`.** While the view is open, main keeps one recursive `fs.watch` on the shown repository's `backlog/` folder, debounced (about 300 ms), and sends a "changed" event carrying the repository ID; the renderer then reloads the list and, if open, the selected task. The watcher closes when the view closes or the repository changes. Alternative rejected: `backlog task list --json --watch` (one long-lived child process per repository, harder to stop cleanly, and needs its own output framing).

5. **View model is pure and unit-tested.** Grouping, sorting, search, done-status (the last configured status), and linked-thread matching live in a renderer module with no React or IPC, so the unit lane proves the rules and the core lane proves the wiring. Statuses not in the config are grouped after the configured ones in first-seen order.

6. **Linked threads from titles.** A thread is linked to task X when it belongs to the repository or one of its worktrees and `splitStageTitle(title).backlogTask === X` (case-insensitive). This reuses the convention the lifecycle already writes (`[Stage] ID: name`, `Role: ID: name`) and needs no new state.

7. **Start thread reuses New thread.** Call the existing New thread entry with the repository's workspace and set the prompt to `Pick up <ID>: <title>`. Nothing is sent, so the user keeps control of Local/Worktree, model and wording. Alternative rejected: starting the thread immediately (surprising, and skips the environment choice).

8. **Preferences in renderer `localStorage`.** Layout, sort, grouping and "show done" are renderer-only layout preferences, like pane widths and theme already are. Keeping them out of `ui-state.json` avoids a UI-state version bump. The last chosen repository is kept in memory for the session; the view opens on the selected workspace's repository when it has a backlog, else the last one shown, else the first repository with a backlog.

9. **Rendering text safely.** Description, plan, notes, summary and comment bodies render through the existing markdown component (no raw HTML). Task text comes from repository files, so it is untrusted.

10. **Sidebar ID becomes its own button.** The row's select button cannot contain another button, so the ID is rendered as a sibling button positioned in the same place, keeping the existing `.session-row__backlog-task` class and text so the current sidebar tests still hold. It is a button only when the thread's repository has a backlog.

11. **Opaque menus, existing tokens.** The repository picker and sort menu use the same opaque menu surface as existing popovers, not `--surface-overlay`. A unit test checks every variable in `backlog.css` exists in every theme.

## Testing approach

- Fixture repositories are built in a temporary folder by the core spec: git repositories "alpha", "beta" (with `backlog/config.yml`) and "gamma" (without), plus a pi-gui worktree of alpha created with the existing worktree helpers.
- The `backlog` CLI is replaced by a fake executable placed first on PATH (`PI_APP_TEST_EXACT_PATH=1`). It serves JSON files stored under each repository's `backlog/` folder, appends each call's working directory and arguments to a log file, and can be told to fail. Its JSON files are real Backlog.md 1.57.4 output: a checked-in script builds the fixture backlog with the real CLI and captures `task list --json`, `task view --json` for every task and `config get statuses`. The unit test parses the same captured files, which ties the fake to the real format.
- Writing the fake's JSON under `backlog/` while the view is open exercises the real watcher.

## Risks / Trade-offs

- [The `backlog` binary is not on the app's PATH, for example installed by a version manager the augmented PATH misses] -> the view says the CLI was not found and shows the install command; nothing else breaks.
- [A future Backlog.md changes the JSON] -> the schema version check refuses it with a clear message instead of showing wrong data; the captured fixture pins the version we tested.
- [Large backlogs] -> one list call per refresh (about 180 ms for 169 tasks); the detail is fetched only for the selected task. Rows are plain DOM; if thousands of tasks become slow, list virtualisation is a later change.
- [Watch storms while an agent rewrites many task files] -> debounce, and at most one list request in flight per repository (a change during a request schedules one more).
- [Recursive watch on Linux] -> supported by the Electron 37 Node; the refresh scenario runs in Linux PR CI.

## Open Questions

None.
