# Design

## Context

- Backlog task TASK-283 holds the user's decisions and UX of 2026-12-09. The user asked for a strict MVP. Items cut from it are in backlog TASK-288 (see the proposal). Worktree runs are TASK-284 and agent-started runs are TASK-250.
- Electron main never runs pi. Each thread family has its own runtime process (an Electron utility process). See `docs/architecture.md`.
- The integrated terminal (`apps/desktop/electron/platform/terminal-service.ts`) does not resolve a login environment itself. `resolveShell()` picks the shell setting, else `process.env.SHELL`, else the platform default. `buildTerminalEnv()` copies `process.env`, sets `TERM=xterm-256color` and drops `TERMINFO` and `TERMINFO_DIRS`. The shell then runs in a pty and reads its own startup files. Main's `process.env.PATH` is widened once at startup by `augmentPosixPath()`.
- The `before-quit` handler in `main.ts` already uses `event.preventDefault()` and a later `app.quit()` to flush state (`quitFlush`). In test mode `window-all-closed` quits on every platform; on Linux and Windows it always quits.
- `NotificationManager` writes every notification as a JSON line to `PI_APP_NOTIFICATION_LOG_PATH` when that is set, and shows nothing in test mode. Core tests read that log.
- The sidebar model (`apps/desktop/src/features/threads/thread-groups.ts`) holds only threads (`ThreadListEntry`). In folder grouping each project header row lists its threads. In time grouping threads sit in time sections, and a project header row shows only for a project without threads.
- Per-window selection is `selectedWorkspaceId`, `selectedSessionId` and `activeView`, kept by `WindowOwner` and projected by `DesktopAppStore.projectStateForView`. `persistUiState` saves the Backlog view as `"threads"`, because older builds reject an unknown view.
- Main exposes test controls on `globalThis.__PI_APP_TEST_HOOKS` only in test mode, for example `runtimeProcesses()`. Core tests stub `dialog` functions from main with `electronApp.evaluate`.
- `WorkspaceRecord.branchName` is set only for worktrees.

## Goals / Non-Goals

**Goals:**

- Run a project folder's own scripts without an agent, see them run, read their output, stop them, and keep their result.
- Own runs outside every pi runtime process.
- Stop the whole process tree reliably.

**Non-Goals:**

- Everything in TASK-288, TASK-284 and TASK-250 (see the proposal).
- Subfolder discovery: a folder with its own `package.json` that is not a pnpm workspace package is found only when it is added as its own project.
- Ending processes left over from a run whose app was killed, not quit, and stopping the runs of a removed project (TASK-285).

## Decisions

### 1. Runs are owned by Electron main

The run owner lives in Electron main, not in a new utility process. Main lives for the whole app session, so window close and runtime crashes cannot touch it. A utility process would need its own protocol and crash handling. Output is batched every 50 ms and memory is bounded (Decision 6). The owner module must not import `electron`, so unit tests can load it in Node.

### 2. Contract

New file `apps/desktop/contracts/project-runs.ts` (browser-safe, no Node imports):

```ts
export type ProjectScriptSource = "root" | "package" | "make";
export interface ProjectScript {
  readonly id: string; // "root:<script>", "package:<package name>:<script>" or "make:<target>"
  readonly source: ProjectScriptSource;
  readonly name: string;
  readonly displayCommand: string; // the package.json text, or "make <target>"
  readonly argv: readonly string[]; // what is started, for example ["pnpm", "run", "dev"]
}
export interface ProjectScriptGroup {
  readonly label: string; // "package.json", the package name, or "Makefile"
  readonly scripts: readonly ProjectScript[];
}
export interface ProjectScriptCatalog {
  readonly workspaceId: string;
  readonly folderName: string;
  readonly branchLabel?: string;
  readonly groups: readonly ProjectScriptGroup[];
  readonly pinnedScriptIds: readonly string[];
}
export type ScriptRunState = "running" | "succeeded" | "failed" | "stopped";
export type ScriptRunStopReason = "user" | "app-quit";
export interface ScriptRunRecord {
  readonly id: string;
  readonly workspaceId: string;
  readonly folderPath: string;
  readonly branchLabel?: string;
  readonly scriptId: string;
  readonly scriptName: string;
  readonly argv: readonly string[];
  readonly startedAt: string;
  readonly endedAt?: string;
  readonly state: ScriptRunState;
  readonly stopReason?: ScriptRunStopReason;
  readonly exitCode?: number;
  readonly signal?: string;
  readonly archivedAt?: string;
}
export interface ScriptRunOutputSnapshot {
  readonly runId: string;
  readonly text: string;
  readonly end: number; // number of characters emitted before this snapshot ends
}
export interface ScriptRunOutputChunk {
  readonly runId: string;
  readonly start: number; // offset of the first character of data
  readonly data: string;
}
```

The log file name is always `<run id>.log`, so the record does not store it.

Pure helpers in the same file:

- `formatRunDuration(ms: number): string`: under 60 s `"<s>s"`; under 1 h `"<m>m <ss>s"`; else `"<h>h <mm>m"`.
- `scriptRunActivityAt(run): string`: `run.endedAt ?? run.startedAt`.
- `scriptRunEndLabel(run): string | undefined`: `"Exit code <n>"`, `"Signal <name>"`, `"Stopped (app quit)"` or undefined.

`DesktopAppState` (`apps/desktop/contracts/desktop-state.ts`): `AppView` gets `"run"`; new `readonly scriptRuns: readonly ScriptRunRecord[]` (archived ones too) and `readonly selectedRunId: string` (`""` when none), both in `createEmptyDesktopAppState`. `DesktopAppViewState` gets `readonly selectedRunId?: string`.

`desktopIpc` and `PiDesktopApi` (`apps/desktop/contracts/ipc.ts`), implemented in `preload.ts` and registered in `register-desktop-ipc.ts` with `expectNonEmptyString` checks:

| Method                                                  | Returns                   | Notes                                                                                     |
| ------------------------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------- |
| `listProjectScripts(workspaceId)`                       | `ProjectScriptCatalog`    | primary workspaces only                                                                   |
| `startScriptRun(workspaceId, scriptId)`                 | `DesktopAppState`         | resolves the script by id from a fresh discovery; never takes a command from the renderer |
| `stopScriptRun(runId)`                                  | `DesktopAppState`         | returns when the stop is sent                                                             |
| `setScriptRunArchived(runId, archived)`                 | `DesktopAppState`         | refused while the run is running                                                          |
| `selectScriptRun(runId)`                                | `DesktopAppState`         | window-scoped, through the window action queue                                            |
| `setProjectScriptPinned(workspaceId, scriptId, pinned)` | `ProjectScriptCatalog`    |                                                                                           |
| `getScriptRunOutput(runId)`                             | `ScriptRunOutputSnapshot` |                                                                                           |
| event `onScriptRunOutput(listener)`                     | unsubscribe function      | channel `desktopIpc.scriptRunOutput`, payload `ScriptRunOutputChunk`                      |

The renderer calls the state-returning methods through `runStateAction`, with keys `scriptRunKey(runId)` and `projectScriptKey(workspaceId, scriptId)` in `action-keys.ts`.

### 3. Script discovery

New file `apps/desktop/electron/project-runs/script-discovery.ts`, `discoverProjectScripts(folderPath): Promise<ProjectScriptGroup[]>`. It runs each time the menu opens and on each start. There is no cache: it reads about ten small files.

- pnpm is used when `packageManager` is a string that starts with `pnpm@`, or `pnpm-lock.yaml` exists. Otherwise npm.
- Root group (`label: "package.json"`): each string entry of `scripts`, `argv` `[pm, "run", name]`.
- Workspace groups: only when `pnpm-workspace.yaml` exists. Parse it with `parse` from the `yaml` package (already a packaged dependency) and take the string entries of `packages`. Patterns that start with `!` are ignored. Expand each pattern by its `/` segments: `*` matches any folder name except `node_modules` and names that start with `.`; any other segment matches literally. A folder counts when its `package.json` has a string `name`. Folders are sorted by path; each package with scripts is a group labelled with its name, `argv` `["pnpm", "--filter", name, "run", script]`. The `workspaces` field of `package.json` is not read.
- Makefile group (`label: "Makefile"`): `parseMakefileTargets(text)` reads every line that does not start with a tab and matches `^([A-Za-z0-9_][A-Za-z0-9_./-]*(?:[ \t]+[A-Za-z0-9_][A-Za-z0-9_./-]*)*)[ \t]*:(?![:=])`. It returns the names in file order, each once. `argv` `["make", target]`. Lines such as `X := 1`, `.PHONY: ...`, `%.o: %.c` and `.hidden:` cannot match.
- Groups come in the order root, workspace packages, Makefile. Empty groups are left out.
- A `package.json` that does not parse is skipped with a console warning. Discovery never throws for a project file's content.
- Commands are spawned as argument lists, never as a shell string, so a script name cannot inject a command.

### 4. The branch label is read from a HEAD file

New file `apps/desktop/electron/project-runs/branch-label.ts`, `readBranchLabel(folderPath): Promise<string | undefined>`. It runs no git command. From the folder upward to the file system root, it looks for `.git`. If `.git` is a file (a linked worktree), it follows its `gitdir: <path>` line; relative paths resolve from that folder. It reads `HEAD` in the git folder: `ref: refs/heads/<name>` gives `<name>`; anything else, or no `.git` found, gives no label. The label is read when the menu lists scripts and when a run starts, and is saved on the run.

### 5. Shell environment

- In `terminal-service.ts`, move the body of `resolveShell()` into an exported `resolveTerminalShell(configuredShell: string | undefined): string`, and export `buildTerminalEnv()`. `TerminalService` keeps calling them, so the terminal does not change.
- New file `apps/desktop/electron/project-runs/shell-environment.ts`, `readShellEnvironment(shell, baseEnv, spawnProcess, timeoutMs = 10_000): Promise<Record<string, string>>`. On POSIX it starts `shell` with `-ilc` and `printf '%s' '<marker>'; command env -0; printf '%s' '<marker>'`, with `baseEnv`, stdin ignored and `detached: true`, and parses the `\0`-separated `KEY=value` list between the markers. On a non-zero exit, a missing marker or the timeout (then the group gets SIGKILL) it returns `baseEnv` and logs a warning. On Windows it returns `baseEnv`.
- The owner caches the result per shell path for the app session.
- The run's environment is that result plus `FORCE_COLOR=1` and `TERM=xterm-256color`, without `TERMINFO` and `TERMINFO_DIRS`. `baseEnv` is `buildTerminalEnv()`.

### 6. The run owner

New file `apps/desktop/electron/project-runs/script-run-owner.ts`:

```ts
export const SCRIPT_RUN_STOP_GRACE_MS = 5_000;
export const SCRIPT_RUN_LOG_CAP_BYTES = 5 * 1024 * 1024;
export const SCRIPT_RUNS_PER_PROJECT = 50;
export type SpawnProcess = (
  command: string,
  args: readonly string[],
  options: SpawnOptions,
) => ChildProcess;
export interface ScriptRunOwnerOptions {
  readonly userDataDir: string;
  readonly getShell: () => string;
  readonly spawnProcess?: SpawnProcess; // default: child_process.spawn on POSIX, cross-spawn on Windows
  readonly stopGraceMs?: number;
  readonly logCapBytes?: number;
  readonly onChanged: () => void;
  readonly onOutput: (chunk: ScriptRunOutputChunk) => void;
  readonly onEndedByItself: (run: ScriptRunRecord) => void;
}
export class ScriptRunOwner {
  initialize(): Promise<void>;
  list(): readonly ScriptRunRecord[];
  activeCount(): number;
  start(workspaceId: string, folderPath: string, script: ProjectScript): Promise<ScriptRunRecord>;
  stop(runId: string, reason?: ScriptRunStopReason): void;
  setArchived(runId: string, archived: boolean): void;
  output(runId: string): Promise<ScriptRunOutputSnapshot>;
  pinnedScriptIds(workspaceId: string): readonly string[];
  setPinned(workspaceId: string, scriptId: string, pinned: boolean): void;
  stopAllForQuit(): Promise<void>;
  flush(): Promise<void>;
}
```

- `start` refuses with `Error("<name> is already running in <folder name>")` when a run of the same `workspaceId` and `scriptId` is `running`. It reads the branch label, resolves the environment, creates the record (`id`: `run-<Date.now() base 36>-<6 random hex>`), and starts `argv[0]` with `argv.slice(1)`, `cwd: folderPath`, `stdio: ["ignore", "pipe", "pipe"]`. On POSIX it passes `detached: true`, so the child leads a new process group. On Windows it passes `windowsHide: true` and no `detached`. A spawn `error` event ends the run as failed, with the message added to the output.
- Stop: record that a stop was asked and its reason; POSIX `process.kill(-pid, "SIGTERM")`; every 100 ms check the group with `process.kill(-pid, 0)` (ESRCH means empty); after the grace time, if the group is not empty, `process.kill(-pid, "SIGKILL")`. The check is on the group, because a group can outlive its leader (spike 3). Windows: `taskkill /pid <pid> /T`, then `taskkill /pid <pid> /T /F` after the grace time.
- End: at the child's `exit` event. With a stop asked, the state is `stopped` with its reason, whatever the code. Else code 0 is `succeeded` and anything else is `failed`. `exitCode` and `signal` are saved as reported. Only a run that ended without a stop calls `onEndedByItself`.
- `stopAllForQuit()` stops every running run with the reason `app-quit` and resolves when every group is empty and the records are saved.
- Output: each stream gets `setEncoding("utf8")`. In memory each run of this session keeps its output with `appendTerminalReplay` from `contracts/terminal-model.ts` (1,000,000 characters, oldest dropped) and `end`, the total number of characters emitted. Chunks are batched per run and passed to `onOutput` at most every 50 ms, each with its `start`. Every byte is appended to `<userData>/runs/<run id>.log` through one serialized queue per run; when the file passes `logCapBytes`, the queue rewrites it to the last 80% of the cap, cut after the first newline in that tail.
- `output(runId)`: the in-memory text and `end` for a run of this session; else the log read as UTF-8 with `end` equal to its length; a missing log gives an empty text.

### 7. Saved runs

New file `apps/desktop/electron/project-runs/script-run-store.ts`, the only module that names `runs.json`:

- File `<userData>/runs.json`: `{ "version": 1, "runs": ScriptRunRecord[], "pinnedScriptIds": { [workspaceId]: string[] } }`.
- `decodeScriptRunsFile(value)` checks every field and rejects unknown fields and versions, like `decodeScheduledTasksFile`.
- `readScriptRunsFile` uses `readJsonWithBackup`; `writeScriptRunsFile` uses `writeFileAtomicQueued` with the decoder. If the file is corrupt and no backup recovers it, the owner keeps the original bytes, starts with no saved runs, and does not write the file this session (a console error says so).
- `retainNewestRuns(runs, perProject = SCRIPT_RUNS_PER_PROJECT)`: per `workspaceId`, keep every running run, then fill up to the limit with the other runs, newest `startedAt` first, in input order.
- `initialize()` reads the file, turns every `running` record into `stopped` with `stopReason: "app-quit"` and `endedAt` equal to its `startedAt`, applies `retainNewestRuns`, deletes the logs of dropped runs, and saves when anything changed.
- The owner saves when a run starts or ends, is archived or restored, and when a pin changes, each time after `retainNewestRuns` and deleting the logs of dropped runs. It never saves on output.
- `scripts/state-owner-boundary.test.mjs`: add `{ token: /\bruns\.json\b/, name: "runs.json", owners: [scriptRunStore] }`, and add `script-run-store.ts` to the owners of `writeFileAtomicQueued`.

### 8. Store and main wiring

In `DesktopAppStore`:

- Construct `ScriptRunOwner` next to `PullRequestOwner`, with `getShell: () => resolveTerminalShell(this.state.integratedTerminalShell)`. `onChanged` sets `this.state = { ...this.state, scriptRuns: [...owner.list()] }` and emits. `onOutput` and `onEndedByItself` go to listeners added with new `subscribeToScriptRunOutput(listener)` and `subscribeToScriptRunEnds(listener)`.
- Call `await this.scriptRuns.initialize()` after `await this.pullRequests.initialize()`. `flushPersistence()` also awaits `scriptRuns.flush()`.
- New methods for the IPC table of Decision 2, plus `activeScriptRunCount()` and `stopScriptRunsForQuit()`. Listing and starting require a workspace with `kind === "primary"` and use its `path`.
- `persistUiState` saves `"threads"` when `activeView` is `"run"` or `"backlog"`. `selectedRunId` is not saved. Because selecting a run keeps `selectedSessionId`, a restart with the run view open shows the thread that was selected before.

In `main.ts`, after the store exists, send each output chunk to every window from `windowOwner.allWindows()` that can publish.

### 9. Quit asks first

At the top of the `before-quit` handler, before anything is disposed:

```ts
if (store && quitRuns !== "stopped" && store.activeScriptRunCount() > 0) {
  event.preventDefault();
  if (quitRuns === "asking") return;
  quitRuns = "asking";
  void askToStopScriptRuns(store.activeScriptRunCount());
  return;
}
```

`askToStopScriptRuns(count)` calls `dialog.showMessageBox` (parented to the main window when it can publish) with `type: "warning"`, the message of the spec, `buttons: ["Quit", "Cancel"]`, `defaultId: 0`, `cancelId: 1`. Quit: `quitRuns = "stopped"`, `await store.stopScriptRunsForQuit()`, then `app.quit()`; the normal flush then runs. Cancel: `quitRuns = "idle"`, and `createAppWindow()` when no window is open. `quitRuns` is a module variable `"idle" | "asking" | "stopped"`.

Closing a window never stops runs. On macOS the app stays open after its last window closes. On Linux and Windows, and in test mode, closing the last window quits, so the prompt appears.

### 10. Notifications

New public `NotificationManager.notifyScriptRunEnded(run: ScriptRunRecord, projectName: string): Promise<void>`, subscribed in `NotificationManager.start()` through `store.subscribeToScriptRunEnds` (the project name comes from the latest state).

- Title: the project name. Body: `<script> succeeded in <formatRunDuration>`, `<script> failed (exit <code>)`, or `<script> failed (<signal>)` when a signal ended it.
- It appends `{ runId, title, body, timestamp }` to the notification log, then returns in test mode or when `Notification.isSupported()` is false, else shows the notification. It has no click handler.
- Script runs notify on success and failure. The thread notification switches in Settings do not apply.
- Do not use the words lead, implementer, reviewer, babysitter, verifier, monitor or stage in the manager source; an existing scenario checks that.

### 11. Selection

- `WindowViewState`, `viewFromState`, `DesktopAppViewState` and `projectStateForView` carry `selectedRunId` like `activeView`.
- `selectScriptRun(runId)` sets `activeView: "run"` and `selectedRunId`, and leaves the thread selection alone.
- `canTogglePrimarySidebar` in `src/app/app-shell-utils.ts` also returns true for `"run"`. No side panel shows in the run view.
- A thread row is marked active only when `activeView !== "run"`; a run row when `activeView === "run"` and its id is `selectedRunId`.

### 12. Sidebar rows and the Run menu

`thread-groups.ts`:

- New `export interface ScriptRunListEntry { readonly kind: "run"; readonly folderId: string; readonly run: ScriptRunRecord }` and `export type SidebarListRow = { readonly kind: "thread"; readonly entry: ThreadListEntry } | ScriptRunListEntry`.
- `WorkspaceThreadGroup` gets `rows`: the group's unarchived top-level threads and unarchived runs, newest first by last activity (`sessionLastInteractedAt` for a thread, `scriptRunActivityAt` for a run), ties by title. `threads` stays for its existing users (shortcuts, thread switcher, pinned threads).
- `RecencyThreadSection` gets `rows` built the same way, each run bucketed by `scriptRunActivityAt` with the same `recencyBucketer`. A run whose project is not in `listFolders(state)` is left out.
- `ThreadSidebarModel` gets `archivedRuns: readonly ScriptRunListEntry[]`, newest first.
- Runs take no thread shortcut number and never nest under a thread.

Renderer, new folder `apps/desktop/src/features/project-runs/`:

- `run-menu.tsx`: the Run button renders in `WorkspaceFolderContent` (`sidebar.tsx`) inside `.workspace-row__actions`, before `+`, only when `workspace.kind === "primary"`. Classes `icon-button workspace-row__action-button`, a play icon, `aria-label={`Run a script in ${workspace.name}`}`. The menu is styled like `.workspace-menu`, anchored to the button, closes on Escape and outside click, and calls `listProjectScripts` each time it opens. Names for tests: `data-testid="run-menu"`; header `data-testid="run-menu-header"`; search input `aria-label="Search scripts"`; `<section aria-label="Running">`, `"Pinned"`, `"All scripts"`; a heading per group; script rows `data-testid="run-menu-script"` with `data-script-id`, the name and the dimmed command in `.run-menu__command`; buttons `Run <name>`, `Stop <name>`, `Show <name>`, `Pin <name>`, `Unpin <name>`. A Running row shows the name, the elapsed time and `Stop <name>`; clicking the row selects the run. Search keeps scripts whose name or command contains the text, ignoring case.
- `run-row.tsx`: `ScriptRunRow`, drawn where `rows` holds a run and in the Archived section. It reuses the `session-row` layout classes plus `run-row`, with `data-testid="run-row"`, `data-run-id` and `data-run-state`. Leading mark `data-testid="run-state-mark"`: a terminal icon with a spinner, a check, a red mark with `title` from `scriptRunEndLabel`, or a grey mark. Then the script name, the branch label in the place of the worktree label, and `data-testid="run-row-time"`: `formatRunDuration` of the elapsed time while running (refreshed every second, for example `3s`), else `formatRelativeTime(scriptRunActivityAt(run))` (for example `now`). Hover actions: `Stop <name>` while running, `Archive <name>` once ended, `Restore <name>` in the Archived section.
- Styles in `apps/desktop/src/styles/project-runs.css`, imported where `sidebar.css` is.

### 13. The run view

`run-view.tsx`: `ScriptRunView`, `data-testid="run-view"`, rendered by `App.tsx` when `activeView === "run"` for the run with `selectedRunId`, or the text `This run is no longer available`.

- Header `data-testid="run-view-header"`: the script name, the command (`argv.join(" ")`), the state, the start time, the duration, and `scriptRunEndLabel` once ended. While running: a spinner, the elapsed time refreshed every second, and `Stop`.
- Body `data-testid="run-output"`: an xterm `Terminal` with `disableStdin: true`, `convertEol: true`, the theme from `terminalThemeFor`, and the font and `FitAddon` set up like `terminal-panel.tsx`. The view subscribes to `onScriptRunOutput`, then asks for the snapshot, writes it, and then writes only chunks whose `start + data.length > end`, skipping the part it already has. xterm follows the end on its own while the viewport is at the bottom.
- xterm's DOM renderer draws palette colours with the classes `xterm-fg-<n>`, which tests read.

### 14. Tests

- Unit: `apps/desktop/tests/unit/project-scripts.spec.ts` (two tests) and `apps/desktop/tests/unit/script-run-owner.spec.ts` (three tests). They build fixture folders under `os.tmpdir()`, use real child processes, and wrap `child_process.spawn` in a recording `spawnProcess`. Process liveness is `process.kill(pid, 0)`, with ESRCH meaning gone. Fixture scripts use npm (no `packageManager`, no lockfile), so no package manager download can happen. The subfolder test makes a git repository with `git init -b main` in the test setup (the test may run git; the owner may not) and puts the project folder `sub` inside it.
- Core: `apps/desktop/tests/core/project-runs.spec.ts`. A shared `setUp()` makes a git workspace on branch `main` with one commit, a root `package.json` whose scripts run small Node files: `hello` (prints `\x1b[31mRED_OUT\x1b[0m`, exits 0), `boom` (exits 3), `where` (prints `process.cwd()`), `serve` (writes `serve.pid` and `child.pid`, starts an idle child, idles), `envcheck`; a `pnpm-workspace.yaml` listing `packages/*` with `packages/web` named `@acme/web` with `dev` (the test never runs it); and a `Makefile` with `build:`. It launches with `notificationLogPath`, creates and selects a thread `Base thread` with `createNamedThread`, and returns the window. Helpers in the spec file: `openRunMenu`, `runFromMenu`, `runRow`, `pidGone`.
- Every core test's `finally` first stubs `dialog.showMessageBox` in main to answer Quit, then calls `harness.close()`, so a failing test with a running script never waits on the prompt.
- The quit test stubs `dialog.showMessageBox` to record the options and answer the index it is given. It asks to quit with `electronApp.evaluate(({ app }) => app.quit())` for the first Cancel, closes the only window with `BrowserWindow.getAllWindows()[0].close()` for the second, and uses `harness.close()` for Quit.
- The outlive test opens the second window with the new window shortcut as `tests/core/multi-window.spec.ts` does, closes the first with `BrowserWindow.close()`, and kills each pid from `__PI_APP_TEST_HOOKS.runtimeProcesses()` with SIGKILL.
- Add the script `test:core:project-runs` to `apps/desktop/package.json`: `pnpm build && node scripts/run-core-spec.mjs apps/desktop/tests/core/project-runs.spec.ts`.

## Spikes

All spikes ran on macOS (Darwin 27, Node 26.4, zsh) in `/tmp/spike-runs`, outside the worktree.

1. **Process group stop.** `spawn("pnpm", ["run", "dev"], { detached: true, stdio: ["ignore", "pipe", "pipe"] })`, where `dev` starts a grandchild: all three were in one group whose id is the pnpm pid, and `process.kill(-pid, "SIGTERM")` ended them in 16 ms.
2. **SIGKILL fallback.** With a script and grandchild that ignore SIGTERM, all three were alive 1.5 s after SIGTERM; `process.kill(-pid, "SIGKILL")` ended them.
3. **A group outlives its leader.** After a leader exited with code 3, `process.kill(-pgid, 0)` still succeeded while its SIGTERM-ignoring child lived; after SIGKILL it threw ESRCH.
4. **stdin closed.** With stdin `"ignore"`, a script reading stdin got end of input at once.
5. **Colours over a pipe.** Without `FORCE_COLOR=1`, `pnpm run` and Node's `styleText` printed no colour codes through a pipe; with it, both did.
6. **Terminal environment.** Starting `/bin/zsh` from a minimal Dock-like environment: `-ilc` took 226 ms with no extra output and gave a PATH with `~/.local/bin` and the Homebrew paths; `-lc` missed `~/.local/bin`; `-ic` missed Homebrew.
7. **Command lookup.** `spawn("mytool", [], { env })` found a tool that exists only in `env.PATH`.
8. **Fake shell for tests.** A shell script that sets `PI_RUN_MARK=from-shell` and runs `/bin/sh -c "$2"` worked with the `-ilc` marker command.
9. **Branch label.** Reading `HEAD` gave `jk` for `~/Projects/pi-gui` and `pi/implement-task-283-23f784` for this worktree through its `gitdir:` file.
10. **Makefile rule.** On a sample with `.PHONY`, `:=`, `?=`, `::=`, a recipe line, `test lint: build`, `%.o: %.c`, `.hidden:`, `$(OUT): src`, `install :` and `z = a:b`, the rule returned `build`, `test`, `lint`, `install`.
11. **xterm colour classes.** `@xterm/xterm` 6.0.0's DOM renderer uses `xterm-fg-<n>`; `terminal-panel.tsx` loads no WebGL renderer.
12. **Quit interception.** `main.ts` already prevents quit in `before-quit`, runs async work and quits again (`quitFlush`); Decision 9 uses the same pattern before it. Core tests already stub `dialog` and `shell` functions from main.
13. **Discovery on the user's projects (MVP rules, read-only, `/tmp/spike-runs/mvp/discover.mjs`).**

| Folder                              | Package manager | Groups (scripts)                                                                                                                                                                       | Branch label                       |
| ----------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `~/Projects/pi-gui`                 | pnpm            | `package.json` 31, `@pi-gui/desktop` 98, `@pi-gui/website` 4, `@pi-gui/catalogs` 3, `@pi-gui/extension-ui` 4, `@pi-gui/pi-sdk-driver` 3, `@pi-gui/session-driver` 2, `@pi-app/video` 4 | `jk`                               |
| `~/Projects/Wordlike`               | none            | `Makefile` 8: lint, format, setup, test, version, bump-patch, bump-minor, bump-major                                                                                                   | `master`                           |
| `~/Projects/ragetetris`             | npm             | `package.json` 20                                                                                                                                                                      | `main`                             |
| `~/Projects/kirsteins.me`           | npm             | `package.json` 7                                                                                                                                                                       | `main`                             |
| `~/Projects/prototypes`             | npm             | `package.json` 4: prepare, hooks:install, lint, lint:fix                                                                                                                               | `main`                             |
| `~/Projects/prototypes/08-survidle` | npm             | `package.json` 39                                                                                                                                                                      | `main`, from the parent repository |

pi-gui's `package.json` also has a `workspaces` field with the same list as `pnpm-workspace.yaml`; ignoring it loses nothing. In `08-survidle`, `npm prefix` prints the folder itself, so `npm run` there runs its own scripts. `/tmp` gave no scripts and no label.

## Risks / Trade-offs

- **Leftover processes after a hard exit, and runs of a removed project.** A run left by an app that was killed keeps running and shows as `Stopped (app quit)`; removing a project hides its runs without stopping them. Backlog TASK-285.
- **Leftovers after a natural end.** When a script exits by itself, processes it left in its group are not ended.
- **Windows.** The Windows paths (cross-spawn, `taskkill /T`, no environment read) have no automatic check: core tests run on Linux and macOS, and Windows CI only packages. The user agreed on 2026-12-09. Windows verification is backlog TASK-287.
- **Native notification popup.** Only the notification log is checked. The user agreed on 2026-12-09.
- **Main event loop.** A script that prints many megabytes per second costs main some time; batching and the memory bound limit it.

## Decisions for open points

1. **Time grouping (user decision, 2026-12-09).** In time grouping, run rows sort into the time sections with the threads, and the Run button exists only on project header rows, which time grouping shows only for projects without threads. So a busy project has no Run button in time grouping. Follow-up: backlog TASK-286.
2. **Pins are saved in `runs.json`** in user data, not in `ui-state.json`. This avoids a UI-state version change.
3. **Starting a run does not change the selection.** The row appears; the user clicks it.
4. **Script runs notify on success and failure** whatever the thread notification switches in Settings say.
5. **Archive is offered only for ended runs**, so a running dev server stays visible.
6. **No discovery cache.** TASK-283 said "cached until the files change". Reading about ten small files per menu open is cheap and always current, so the MVP has no cache.

## Review fix round 1

Findings of the review of PR #67 at `e36c8991` (`.pi/task/review-log.md`), numbered as there. The reviewer's repro scripts are in `/tmp/pi-pr67-review.5sc314` (`owner-repro.cjs`, `check-gaps.cjs`, `review-electron.spec.ts`). 21 findings are accepted and 1 is refuted. No fix changes a scenario's WHEN, THEN or Verified by line. New regression tests that no scenario names are listed with each fix.

Spike for this round: under Playwright's TypeScript transform, a unit test can replace a method of `require("node:fs/promises")` (for example `appendFile`), and code that did `import { appendFile } from "node:fs/promises"` calls the replacement, because the import compiles to a property read at call time (`/tmp/pwpatch/patch.spec.ts`, passed). The unit tests below that "hold" a file call use this, and restore the method in `finally`. A dash-name spike (`/tmp/dash-spike.*`) showed `npm run -v` prints npm's version, while `npm run -- -v`, `pnpm run -- -v` and `pnpm --filter w run -- -v` run the script `-v`; `pnpm run -- build` and `npm run -- build` run `build`.

### R1.1 Run ids are checked before any log path is built (accepted)

`getScriptRunOutput` passes a renderer string to `output()`, which joins it into a path. `decodeRun` accepts any non-empty id, and pruning unlinks by id.

- In `contracts/project-runs.ts` add `export const SCRIPT_RUN_ID_PATTERN = /^run-[0-9a-z]+-[0-9a-f]{6}$/`. The owner already makes ids of that form.
- `script-run-store.ts` `decodeRun`: fail `${path}.id` when the id does not match the pattern. One bad id makes the whole file invalid, like every other bad field.
- `script-run-owner.ts` `logPath(runId)`: throw `Error("Invalid run id")` when the id does not match.
- `output(runId)`: throw `Error("Unknown run: <id>")` when the id is neither in `this.records` nor in `this.memory`, before reading anything.
- The test "saved runs and logs are bounded" saves ids such as `old-0` and `live`, which the new check rejects. Give its saved runs valid ids: `run-old<i>-000000` for the finished runs and `run-live-000000` for the running one. The ids it passes only to `retainNewestRuns` need no change. The scenario text names no ids, so it does not change.
- Test (new unit test in `script-run-owner.spec.ts`, "a run id that is not a known run reads no file"): `owner.output("../../outside")` and `owner.output("run-zz-000000")` reject with `Unknown run`; a `runs.json` with one run whose id is `../x` loads as invalid (`list()` is empty). It fails before the fix because `output` resolves with the content or an empty text and the decoder accepts `../x`.

### R1.2 A second quit waits for the runs to stop (accepted)

`main.ts` sets `quitRuns = "stopped"` before `stopScriptRunsForQuit()` resolves, so a second `before-quit` skips the wait.

- `quitRuns` becomes `"idle" | "asking" | "stopping" | "stopped"`.
- In `askToStopScriptRuns`, on Quit: `quitRuns = "stopping"`, `await quittingStore.stopScriptRunsForQuit()`, then `quitRuns = "stopped"` and `app.quit()`. If the stop throws, log it and still set `"stopped"` and quit.
- In `before-quit`, before the active-run check: `if (quitRuns === "asking" || quitRuns === "stopping") { event.preventDefault(); return; }`. The existing check stays for `"idle"`.
- Test (new core test in `project-runs.spec.ts`, "a second quit request waits for the runs to stop"), from the reviewer's `review-electron.spec.ts`: the fixture gets a root script `stubborn` (`node stubborn.js`, which writes `stubborn.pid` and a file `term` on SIGTERM, ignores SIGTERM and idles). Stub the prompt to answer Quit, run `stubborn`, call `app.quit()`, wait for `term`, call `app.quit()` again, wait for the app to exit, then assert the `stubborn` pid is gone. It fails before the fix: the app exits about 80 ms after the second request with the process alive.

### R1.3 Start publishes a run only once its process exists, and quit waits for starts (accepted)

`start` adds the running record before the log file is created and before the spawn, so quit can mark it stopped without a pid, and a failed log creation leaves a running record with no process. Also a quit during the shell environment read sees no active run.

- Restructure `start`: do every awaited step first (branch label, environment, `mkdir` of `runs/`, `writeFile` of the empty log). Then, with no `await` in between: check `this.closing` (throw `Error("pi-gui is quitting")`), create the record and the live entry, add the record, call `launch`, `save()`, `onChanged()`. A failure in any awaited step leaves no record. If the log file was created and a later step throws, unlink it.
- Track each in-flight start: `private readonly startsInFlight = new Set<Promise<unknown>>()`; `start` adds its own promise and removes it in `finally` (keep the existing `starting` key set for the duplicate check).
- `activeCount()` returns the running records plus `this.starting.size`, so the quit prompt also covers a start in progress.
- `stopAllForQuit()`: set `this.closing = true`, `await Promise.allSettled([...this.startsInFlight])`, then stop the running runs and wait (see R1.4).
- Tests (new unit tests in `script-run-owner.spec.ts`, from `owner-repro.cjs`): "quit during a start leaves no process": hold `fs/promises.writeFile` for the empty log file, start, call `stopAllForQuit()`, release; `stopAllForQuit()` resolves within 2 s, the start rejects with `pi-gui is quitting`, and the spawn recorder saw no call for the script. "a start whose log cannot be created leaves no running run": a regular file named `runs` in user data; `start` rejects and `activeCount()` is 0 and `list()` is empty. Both fail before the fix (a hang with a live child; `activeCount()` is 1).

### R1.4 Quit waits for every process group that is still being stopped (accepted)

`stopAllForQuit` waits only on runs whose state is `running`. A user Stop whose leader exits while a SIGTERM-ignoring child lives marks the run stopped, so quit skips that group and its SIGKILL.

- Add `private readonly stoppingGroups = new Set<Promise<void>>()`. `watchGroup` and `stopOnWindows` add their `groupEmpty` promise and remove it when it resolves.
- `stopAllForQuit()` (after R1.3's start wait): stop every running run with `app-quit`, then `await Promise.all([...this.stoppingGroups, ...ended promises of the runs it stopped])`, then `flush()`.
- Test (new unit test, "quit waits for a group already being stopped"), from `owner-repro.cjs`: stop grace 1200 ms; a leader that starts a SIGTERM-ignoring child; user Stop; wait until the run shows `stopped`; `await stopAllForQuit()`; then the child pid is gone. It fails before the fix: the child is alive when quit resolves.

### R1.5 Pending log output is bounded (accepted)

Every output event chains a promise that holds its chunk, so a slow disk lets memory grow without limit.

- Replace `logQueue` in `LiveRun` with `logPending: string`, `logReplace: boolean`, `logWriting: Promise<void> | undefined` and `logDisposed: boolean`.
- `appendLog(runId, live, data)`: return when `logDisposed`. Append `data` to `logPending`. When `logPending.length > logCapBytes`, set `logPending = logPending.slice(-logCapBytes)` and `logReplace = true` (the file then holds only older output, so it is replaced). When `logWriting` is undefined, set it to `this.drainLog(runId, live)`.
- `drainLog`: loop while `logPending` is not empty and not `logDisposed`: take `logPending` and `logReplace`, clear both, then `writeFile` (replace) or `appendFile`, update `logSize`, and trim when over the cap (R1.7). Catch and warn on errors. After the loop, set `live.logWriting = undefined` with no `await` between the loop check and the assignment.
- `flush()` awaits `logWriting` of every live run.
- Test (new unit test, "a stalled log disk keeps output bounded"), from `owner-repro.cjs`: hold `fs/promises.appendFile` for the run's log; a script writes 16 MiB; after it ends, release; record every byte handed to `appendFile` and `writeFile` for that log after the release. The total is at most `SCRIPT_RUN_LOG_CAP_BYTES + 65536`, and the log ends with the last bytes written. It fails before the fix: 16 MiB is handed to `appendFile`.

### R1.6 A pruned run's log stays deleted (accepted)

Retention unlinks a dropped run's log while appends are still queued; a queued append recreates it.

- `deleteLogsOf(runs)`: for each run with a live entry, set `logDisposed = true`, clear `logPending`, and `await live.logWriting`; then delete it from `live` and `memory`, then unlink the log. `appendLog` ignores data once `logDisposed` is set (R1.5).
- Test (new unit test, "a pruned run's log is not recreated"), from `owner-repro.cjs`: 49 saved runs of project `ws`, newer than now; hold `fs/promises.appendFile`; run `a` (prints a line) and let it succeed; run `b` so `a` is pruned; release; `flush()`; `a`'s log does not exist. It fails before the fix: the log is recreated with `result`.

### R1.7 Trimming keeps the newest output (accepted)

The trim cuts after the first newline of the tail even when that newline is the tail's last byte, which leaves an empty log.

- New function `trimLogTail(bytes: Buffer, keep: number): Buffer` in `script-run-owner.ts`: take the last `keep` bytes; when the tail has a newline before its last byte, cut after the first one; otherwise skip leading UTF-8 continuation bytes (`0x80` to `0xBF`) so the tail starts at a character. `drainLog` uses it with `keep = Math.floor(logCapBytes * 0.8)`.
- Test (new unit test, "a long last line keeps its newest bytes in the capped log"), from `owner-repro.cjs`: cap 1000; a script prints 1200 `x` then `LAST` and a newline; the log is not empty, at most 1000 bytes, and ends with `LAST\n`. It fails before the fix: the log is 0 bytes.

### R1.8 Every environment fallback keeps the required variables (accepted)

The probe's closing `printf` hides a failed `env`, so two adjacent markers give an empty environment; and when `getShell()` throws, `FORCE_COLOR` and `TERM` are not set.

- `shell-environment.ts`: the probe command becomes `printf '%s' '<marker>'; command env -0 && printf '%s' '<marker>'`. A failed `env` then leaves no second marker and a non-zero exit, which already fall back to `baseEnv`.
- `script-run-owner.ts` `environment()`: compute the base environment (the shell's, or `buildTerminalEnv()` when `getShell()` throws), then apply `FORCE_COLOR=1`, `TERM=xterm-256color` and the removal of `TERMINFO` and `TERMINFO_DIRS` in one place for both.
- Tests (new unit tests, from `owner-repro.cjs`): "a failing env command falls back to the main environment" (a fake `env` that exits 1 on `PATH`; `readShellEnvironment` returns `baseEnv`) and "a shell that cannot be used still sets force color" (`getShell` throws; a script printing `FORCE_COLOR` prints `1`). Both fail before the fix (`{}`; `undefined`).

### R1.9 A script name that starts with a dash runs as a script (accepted)

`npm run -v` prints npm's version instead of running the script `-v`.

- `script-discovery.ts`: when a package script name starts with `-`, put `--` before the name: `[pm, "run", "--", name]` and `["pnpm", "--filter", pkg, "run", "--", name]`. Other names keep their argv, so the scenarios' commands do not change. Makefile targets cannot start with `-` (the rule's first character class).
- Test (new unit test in `project-scripts.spec.ts`, "a script name that starts with a dash runs as that script"): an npm folder with the root script `-v`, and a pnpm folder with a workspace package `w` with the script `-v`; the argv are exactly `["npm", "run", "--", "-v"]` and `["pnpm", "--filter", "w", "run", "--", "-v"]`. It fails before the fix.

### R1.10 Backup recovery for a parseable but schema-invalid file (refuted)

The current behaviour is the repo's rule, not a breach of it:

- `docs/architecture.md` says "If the primary JSON is corrupt and the backup is valid, reads recover from the backup" and "Invalid saved data without a usable backup is not overwritten or pruned". `readJsonWithBackup` defines "corrupt" as a JSON parse failure, and `writeFileAtomicQueued` uses the same definition.
- Every other store decodes only the value `readJsonWithBackup` picked and stops on a decode failure: `scheduled-task-store.ts:195`, `workflow-store.ts:13`, `workspace-icons/store.ts:43`, `app-store-persistence.ts:72`. Design Decision 7 follows them.
- `writeScriptRunsFile` decodes the payload before writing, so the app never writes a parseable, schema-invalid primary. Only a hand edit makes one, and then the owner keeps the bytes and does not write, which is the safe outcome the rule asks for.
- Recovering per record from the backup would be a new persistence behaviour that differs from the shared rule. It is out of this MVP's scope.

### R1.11 A reopened menu does not wait on a skipped list request (accepted)

`run-menu.tsx` lists through `runAction` with a fixed key; a second start of a pending key runs nothing, and the first result goes to the unmounted menu.

- Listing is a read, not a state change. Call `api.listProjectScripts(workspace.id)` directly in the effect, keep the `cancelled` flag, and set `error` from a rejection (strip nothing else). Remove the `projectScriptKey(workspace.id, "list")` key.
- Test (new core test in `project-runs.spec.ts`, "a reopened run menu lists its scripts after a dismissed load"), from `review-electron.spec.ts`: hold `pi-gui:list-project-scripts` with `slowMainIpc`, open the menu, wait for the call, press Escape, open it again, release; `Run hello` becomes visible within 5 s. It fails before the fix.

### R1.12 The Run menu fits in the window (accepted)

The menu always opens 6 px below its button and can end below the window.

- In `run-menu.tsx`, position in a `useLayoutEffect` after the menu renders: read the button's rect and the menu's natural height (`scrollHeight`). Space below is `innerHeight - rect.bottom - 6 - 8`, space above is `rect.top - 6 - 8`. Open below when the menu fits below or there is more space below than above; else open above (`top = rect.top - 6 - height`). Set `maxHeight` to the chosen space and keep `top` at least 8. The menu element gets `overflow-y: auto` in `project-runs.css` so its contents scroll inside `maxHeight`. `left` stays as it is.
- Test (new core test, "the run menu fits in the window at the bottom of the sidebar"), from `review-electron.spec.ts`: 24 projects with one script each in folder grouping; open the last project's menu; `Run hello` is fully in the viewport. It fails before the fix.

### R1.13 Shortcut numbers follow the rows the sidebar shows (accepted)

The sidebar previews `rows` (runs and threads), but `visibleThreadShortcutOrder` previews `threads`, so a thread pushed out of the preview by a newer run still gets a number.

- `thread-groups.ts` `visibleThreadShortcutOrder`: preview `group.rows` and `section.rows` with `threadHistoryPreview`, then keep only `kind === "thread"` rows and take their `entry`. Pinned and archived threads are unchanged.
- Test (new unit test in `thread-groups.spec.ts`, "the shortcut order skips threads a newer run pushes out of the preview"): folder grouping, one folder with five threads and one run newer than all of them, history not expanded; the order holds exactly the four newest threads. It fails before the fix (five threads).

### R1.14 to R1.22 Test assertions match their scenarios (accepted)

Each of these strengthens the test behind an existing scenario. No WHEN, THEN or Verified by line changes.

- **R1.14** `project-scripts.spec.ts`, both scenario tests: compare each script's `argv` array with `toEqual` (for example `["pnpm", "--filter", "@acme/web", "run", "dev"]`), not `argv.join(" ")`.
- **R1.15** `project-runs.spec.ts`, "the menu lists, searches and pins the scripts": the shared fixture gets a root script `preview` with the command `node preview.js --dev` (never run), so `dev` matches a command and not a name. Assert that the search `dev` leaves exactly `root:preview` (a command match) and `package:@acme/web:dev` (a name match), and that `.run-menu__command` of every fixture script equals its `package.json` text or `make <target>`. The empty search then shows 9 rows: 6 root scripts plus `stubborn` (R1.2), `@acme/web` `dev` and `make build`. The `stubborn` script of R1.2 has no `dev` in its name or command.
- **R1.16** "a script runs in the project folder and its row appears under the project": find the `where` row inside the project's group, `.workspace-group[data-workspace-id="<id>"]` (id from `getDesktopState`), not in the whole window.
- **R1.17** "the run owner runs no git command and labels a subfolder project": the recorder also keeps `options.cwd`. Assert the two calls exactly: `[shell, "-ilc", <a string that contains "env -0">]`, and `["npm", "run", "x"]` with `cwd` equal to `sub`.
- **R1.18** Both fake shells (`makeFakeShell` in `project-runs.spec.ts`, `fakeShell` in `script-run-owner.spec.ts`) start with `[ "$1" = "-ilc" ] || exit 1`, so a missing flag loses the marker and the environment test fails.
- **R1.19** "rows show running, succeeded, failed and stopped runs": for `hello` the mark contains a visible `svg` whose computed `color` equals that of a probe element styled `color: var(--status-success)`; for `boom` the `.run-row__dot` is visible and its computed `background-color` equals a probe styled `background: var(--status-error)`, plus the tooltip; for the stopped `serve` the dot's background equals a probe styled `background: var(--muted-soft)`. After the stop, assert `now` in `run-row-time` on `hello`, `boom` and `serve`, then again 2 seconds later. Create the probe elements in the page with `page.evaluate`, read `getComputedStyle`, and remove them.
- **R1.20** "a run keeps running after its window closes and every runtime crashes": kill each listed runtime pid without catching errors, then poll `__PI_APP_TEST_HOOKS.runtimeProcesses()` until it lists none of the killed pids (main saw each exit) before the 2-second wait and the checks.
- **R1.21** "success and failure notify, a stop does not": add `scriptRunNotificationsSettled(): Promise<void>` to `NotificationManager`, which awaits every `notifyScriptRunEnded` call still in progress (keep them in a `Set<Promise<void>>`), and expose it as `__PI_APP_TEST_HOOKS.scriptRunNotificationsSettled()` in `main.ts`. The run owner calls `onEndedByItself` in the same tick as the state change, so once the row shows `stopped` any notification for it has started. The test reads the run ids of `hello`, `boom` and `serve` from `getDesktopState`, waits for the hook after `serve` shows stopped, removes the one-second sleep, and matches log entries by `runId`: exactly one each for `hello` and `boom` with their bodies and the project title, and none with `serve`'s id. Keep the manager source free of the words its existing check forbids.
- **R1.22** "saved runs and logs are bounded": assert the exact sets of retained ids with `toEqual` on sorted arrays: for the rule, A's active run plus A's 49 newest ids, and B's 3 ids; for the loaded file, the 50 kept ids and exactly the 50 log files left in `runs/` (by id).

## Review fix round 2

Open findings after the second review at `9b0c0b25` (`.pi/task/review-log.md`). Evidence is in `/tmp/pi-pr67-round1-review.T3jPNx`. Both are accepted. Neither fix changes a scenario's WHEN, THEN or Verified by line.

### R2.1 Quit drains a process group that is still stopping, without a prompt (accepted)

Checked: `activeCount()` (`script-run-owner.ts:159`) counts running records and starts, not `stoppingGroups`. A user Stop whose leader exits while a child ignores SIGTERM leaves the row `stopped`, so `before-quit` (`main.ts`) takes the normal path. The app then exits before the 5-second SIGKILL, and the child lives on. The reviewer's Electron repro "quit after manual stop waits for a still-live process group" shows the app exiting 78 ms after quit with the child alive.

Chosen behaviour: quit waits silently for the drain, with no prompt. It is the smallest behaviour the spec allows:

- "Quitting with active runs asks first" asks only "with active runs". The row already reads stopped, so it is not an active run, and a prompt saying "1 run is still running" would be false.
- "Stop ends the run's whole process group" requires SIGKILL to the group "if any of its processes is alive 5 seconds later". Quitting before that breaks this requirement, so quit must wait. The wait is at most the grace time plus one 100 ms poll.

Fix:

- `script-run-owner.ts`: add `hasStoppingGroups(): boolean`, returning `this.stoppingGroups.size > 0`. `activeCount()` does not change.
- `app-store.ts`: add `scriptRunGroupsStopping(): boolean`, returning `this.scriptRuns.hasStoppingGroups()`.
- `main.ts` `before-quit`, right after the existing active-run prompt check and before anything is disposed:

  ```ts
  if (store && quitRuns === "idle" && store.scriptRunGroupsStopping()) {
    event.preventDefault();
    quitRuns = "stopping";
    store
      .stopScriptRunsForQuit()
      .catch((error: unknown) =>
        console.error("[main] Stopping script runs for quit failed", error),
      )
      .finally(() => {
        quitRuns = "stopped";
        app.quit();
      });
    return;
  }
  ```

  `stopScriptRunsForQuit()` already awaits every promise in `stoppingGroups` (R1.4). It has no running run to stop here. A second quit request during the drain is held by the existing `"stopping"` check (R1.2).

- Test (new core test in `project-runs.spec.ts`, "quit after a stop waits for the stopped process group"), from the reviewer's repro:
  - Before opening the menu, the test writes `orphan.js` into the project and adds the root script `orphan` (`node orphan.js`) to its `package.json`. The test does this itself, not the shared fixture, so other tests' menu counts do not change. Discovery reads the files each time the menu opens.
  - `orphan.js` starts a child with `stdio: "ignore"`. The child writes `orphan-child.pid`, writes `orphan-term` when it gets SIGTERM, ignores SIGTERM, and idles. The leader keeps the default SIGTERM handling.
  - Stub `dialog.showMessageBox` in main to record each call and answer Quit.
  - Run `orphan` from the menu and wait for `orphan-child.pid`. Stop it from its row and wait for the row to show `stopped`, then for `orphan-term`. Assert that the child is alive.
  - Call `app.quit()` and wait for the app process to exit.
  - Assert that the child pid is gone and that `showMessageBox` was never called.
  - It fails before the fix: the app exits at once and the child is alive.

### R2.2 Output of a pruned run is dropped and never served (accepted)

Checked: `deleteLogsOf` sets `logDisposed` and deletes `memory` and `live`. But the stream listeners in `launch` keep the `live` object, and `appendOutput` (`script-run-owner.ts:461`) checks no flag before it writes `this.memory`. A descendant that inherited the output pipe and writes after the prune recreates the memory entry. `output()` (`script-run-owner.ts:273`) accepts an id that is in `memory`, so it serves that output. The reviewer's `verify-round1.cjs` "late data cannot resurrect the output of a pruned run" got `LATE` back for the pruned id.

Fix:

- Rename `LiveRun.logDisposed` to `disposed`, because it now stops all output handling, not only the disk log. `deleteLogsOf` sets it as it does now.
- `appendOutput`: return at once when `live.disposed`, before touching `replay`, `pending`, `memory`, the batch timer or the log.
- `flushPending`: when `live.disposed`, clear `pending` and the timer and call no `onOutput`.
- `output(runId)`: retained records are the only authority. Throw `Unknown run: <id>` when `this.records` has no run with that id, whatever `memory` holds. Since R1.3 a run's record exists from the moment its live entry and memory exist, so no current run loses its output.
- Test (new unit test in `script-run-owner.spec.ts`, "late output of a pruned run is dropped"), from `verify-round1.cjs`:
  - Save 49 finished runs of project `ws`, newer than now, with valid ids.
  - Run `a`: its leader starts an unref'd child with `stdio: ["ignore", "inherit", "inherit"]`, which prints `LATE` once a file `release` exists, then exits. The leader exits 0 at once.
  - Keep `a`'s `ChildProcess` from the spawn recorder. Wait until `a` succeeds. Run `b`, then wait until `a` is no longer in `list()` and its log file is gone.
  - Create `release`, then `await once(childOfA, "close")`. `close` fires only after the inherited pipe closes, so every `data` event for `LATE` has been handled. No sleep is needed.
  - Assert that `owner.output(a.id)` rejects with `Unknown run`, and that the spy passed as `onOutput` got no chunk with `a.id` after the prune.
  - It fails before the fix: `output` returns `LATE`.
