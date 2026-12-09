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
