# Design

## Context

- Today only the lifecycle plugin looks at pull requests. `plugins/lifecycle/src/gates.ts` and `merge-ready.ts` run `gh pr view` on the current branch. `push-guard.ts` runs `gh pr list --head <branch> --state all`. Only the current branch's pull request is ever seen.
- A lifecycle task is one linked git worktree on its own branch. The lead and all its workers run in that folder. The plugin writes `.pi/task/state.json` there on the lead's first message (`plugins/lifecycle/extensions/lifecycle.ts`, `assignRole`).
- Electron main already owns the catalog (folders, threads, archive state) and builds the `SessionRecord`s the renderer receives (`buildWorkspaceRecords` in `apps/desktop/electron/application/app-store-utils.ts`).
- Main already receives every thread's tool events. `toolStarted` carries the tool name and its input (for `bash`, `input.command`). `toolFinished` carries the saved output (`{ content, details }`). See `packages/pi-sdk-driver/src/session-supervisor.ts` (`tool_execution_start`, `tool_execution_end`). The store passes every event to listeners added with `DesktopAppStore.subscribeToSessionEvents`.
- Main already runs CLIs with an injectable runner: `BacklogOwner` (`apps/desktop/electron/platform/backlog/backlog-owner.ts`). `WorkspaceIconOwner` shows the pattern for an owner that saves to user data and asks the store to refresh state through `onChanged`.

## Goals / Non-Goals

**Goals:**

- Know every pull request of a lifecycle task and the state of each, with near certainty in everyday use.
- Say unknown whenever the app is not sure. Never turn a failure into "no pull request".
- Keep the store and the sources usable for threads outside lifecycle tasks later, without a redesign.
- Put the result in the state the renderer already receives, so later views can use it.
- Keep `gh` use bounded with dozens of task worktrees.

**Non-Goals:**

- Tracking threads outside lifecycle tasks.
- Interpreting pull requests (replaced, abandoned, expected).
- Any UI: the sidebar, the floating task summary (TASK-244.1), the chat header. No renderer component or style changes.
- Lifecycle gate rules and thread title changes.
- Parsing pull request URLs from tools other than `bash` running `gh pr create`. Pull requests opened another way from the task branch are still found by the branch source.
- Pruning saved entries of removed worktrees.

## Decisions

### 1. The store lives in Electron main

A new owner, `PullRequestOwner`, lives in `apps/desktop/electron/pull-requests/` and is created by `DesktopAppStore`. It saves to `pull-requests.json` in the app's user data folder.

Why main:

- Main sees all threads: their folders, archive state, and tool events. No new runtime extension, bridge method, preload API or IPC channel is needed. `pi-sdk-driver` does not change.
- Main can refresh tasks whose threads are idle and whose runtime process is not running. A plugin only runs inside live sessions, and one copy per runtime process would multiply `gh` calls.
- One queue in one process bounds `gh` use for all tasks.
- Agnostic: the unit is a folder path. The lifecycle rule is one function (`pullRequestUnits`). The renderer only sees a list per thread. To cover non-lifecycle threads later, only that function and, for threads that share a checkout, the unit key change.

Rejected: the lifecycle plugin writing `.pi/task/pull-requests.json`. It ties the data to lifecycle folders, it cannot refresh idle tasks, and the app would have to read plugin files anyway. Rejected: carrying the data in the thread title like the stage badge. A list with states does not fit in a title.

A later lifecycle rule can ask main for a folder's list through a runtime bridge call. That is not built here.

### 2. What is tracked

`pullRequestUnits(folders)` in `apps/desktop/electron/pull-requests/units.ts` takes `readonly { path: string; hasUnarchivedThread: boolean }[]` and returns `PullRequestUnit[]` (`{ path: string; refresh: boolean }`). A folder is a unit when `<path>/.git` is a file and `<path>/.pi/task/state.json` exists. `refresh` is `hasUnarchivedThread`.

The check reads the folder, not `WorkspaceRecord.kind`. A task worktree opened directly as a project can show as `kind: "primary"` in the catalog, so `kind` is not reliable here. The branch is also read from the folder at refresh time, not from the catalog's `branchName`.

### 3. Sources

Branch source. At each refresh the owner runs, in the folder:

1. `git branch --show-current`. Empty output means a detached HEAD. That counts as a failed branch lookup.
2. `gh pr list --head <branch> --state all --limit 100 --json number,url,state,isDraft`.

Created source. `createdPullRequestUrls(command, output)` in `apps/desktop/electron/pull-requests/created-urls.ts` returns the pull request URLs in `output` when `command` runs `gh pr create`, in order of first appearance and without duplicates, else `[]`.

- Command test: `/(?:^|[\s;&|(])gh\s+(?:(?:-R|--repo)(?:\s+|=)\S+\s+)?pr\s+create(?=\s|$)/`.
- URL pattern: `/https:\/\/[A-Za-z0-9.-]+\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/(\d+)(?!\d)/g`. The repository is `<owner>/<name>` from groups 1 and 2; the number is group 3.
- URLs are taken whether the call succeeded or failed. A failing `gh pr create` that says the pull request already exists prints its URL, and that pull request belongs to the task.

The owner's `observe(path, event)` reads the events:

- `toolStarted` with `toolName === "bash"`, a string `input.command`, and `path` a current unit: remember `callId -> command`.
- `toolFinished` with a remembered `callId`: forget it, join the `text` of every `{ type: "text" }` item in `output.content`, and call `createdPullRequestUrls`. Add each new URL to the folder's `createdUrls`, save, and queue the folder at once.
- `runCompleted` or `runFailed` in a unit with `refresh: true`: the run-end trigger (Decision 6).

The store adds one listener in its constructor with `this.subscribeToSessionEvents((event, state) => ...)`. It finds the folder path as `state.workspaces.find((w) => w.id === event.sessionRef.workspaceId)?.path` and calls `observe` when there is one.

### 4. State of one pull request

The view is `gh pr view <url> --json number,url,state,isDraft`, run in the folder. A full URL works from any folder (spike 2). Mapping from `gh` JSON, used for both `pr list` items and `pr view`:

| `state`  | `isDraft` | app state |
| -------- | --------- | --------- |
| `MERGED` | any       | `merged`  |
| `CLOSED` | any       | `closed`  |
| `OPEN`   | `true`    | `draft`   |
| `OPEN`   | `false`   | `open`    |

`state` wins over `isDraft`: GitHub reports closed drafts with `isDraft: true` (spike 3). A `pr list` result that is not an array, or any item without an integer `number`, a `url` matching the URL pattern, a known `state` and a boolean `isDraft`, makes the whole lookup fail. A `pr view` result with the same faults fails that view.

### 5. Known or unknown

Contract, in a new file `apps/desktop/contracts/pull-requests.ts`:

```ts
export type PullRequestState = "open" | "draft" | "merged" | "closed";
export interface PullRequestRecord {
  readonly url: string;
  readonly repository: string; // owner/name
  readonly number: number;
  readonly state: PullRequestState;
}
```

`SessionRecord` in `apps/desktop/contracts/desktop-state.ts` gets `readonly pullRequests?: readonly PullRequestRecord[]`. Absent means unknown. An empty array means the app is sure there is none. Every thread of a unit carries the same list.

`pullRequestsFor(path)` returns:

- `undefined` when the owner is disabled (Decision 7) or `path` is not a current unit;
- `undefined` when the folder has no successful branch lookup;
- `undefined` when any URL in the union of the branch lookup's URLs and `createdUrls` has no known state;
- otherwise one `PullRequestRecord` per URL in that union, sorted by `repository`, then `number`.

A failed refresh changes nothing that was saved. So the last known list stays, and a folder that was never looked up stays unknown.

### 6. Refresh triggers and bounds

Owner options:

```ts
export type CommandRun = (
  command: "gh" | "git",
  args: readonly string[],
  cwd: string,
) => Promise<string>;
export interface PullRequestOwnerOptions {
  readonly userDataDir: string;
  readonly onChanged: () => void;
  readonly run?: CommandRun; // default below
  readonly periodMs?: number; // default 600_000
  readonly minGapMs?: number; // default 60_000
}
```

The default `run` uses `execFile` with a 15 second timeout and `windowsHide: true`. It resolves stdout on exit 0 and rejects on a non-zero exit, a timeout or a missing binary. `git` runs with `isolatedGitEnvironment()` from `apps/desktop/electron/platform/files/git-environment.ts`.

Methods: `initialize(): Promise<void>`, `setUnits(units: readonly PullRequestUnit[]): void`, `pullRequestsFor(path: string): readonly PullRequestRecord[] | undefined`, `observe(path: string, event: SessionDriverEvent): void`, `idle(): Promise<void>` (resolves when nothing is queued or running), `dispose(): void` (clears all timers).

Triggers, only for units with `refresh: true`:

- Launch: `setUnits` queues each such unit the first time it appears in this app run.
- Created URL: queued at once, with no gap check.
- Run end: queued when the unit's last refresh started at least `minGapMs` ago. Otherwise one timer per unit queues it at `lastStart + minGapMs`; more run ends before then add nothing.
- Period: `initialize` starts an interval of `periodMs` that queues every such unit.

Every timer the owner starts calls `unref()`.

Queue: first in, first out. A unit is in the queue at most once. At most two refreshes run at once, and a refresh runs its commands one after another, so at most two commands run at once. A trigger for a unit that is running marks it, and it is queued again when its refresh ends.

One refresh: the branch lookup (Decision 3), then `gh pr view` for each created URL that the branch lookup of this refresh did not return and whose saved state is not `merged`. Results are stored under the URL as it was recorded. If anything changed, the owner saves and calls `onChanged`.

Cost: 12 of the 91 task worktrees on this machine have an unarchived thread (spike 5). That is about 12 `gh pr list` calls every 10 minutes, plus a few after runs. Each takes under a second (spike 1).

### 7. Saved file

`<userData>/pull-requests.json`:

```json
{
  "version": 1,
  "folders": {
    "/path/to/worktree": {
      "createdUrls": ["https://github.com/acme/docs/pull/3"],
      "branchLookup": {
        "branch": "pi/ship",
        "urls": ["https://github.com/acme/widgets/pull/7"],
        "checkedAt": "2026-12-09T10:00:00.000Z"
      }
    }
  },
  "pullRequests": {
    "https://github.com/acme/widgets/pull/7": {
      "repository": "acme/widgets",
      "number": 7,
      "state": "merged",
      "checkedAt": "2026-12-09T10:00:00.000Z"
    }
  }
}
```

It is read with `readJsonWithBackup` and written with `writeFileAtomicQueued` (`apps/desktop/electron/persistence/atomic-file-write.ts`). The decoder rejects any other version, missing fields or wrong types. If the file is corrupt and no backup recovers it, the owner is disabled: it reports unknown for every folder, runs no command, and never writes, so the original bytes stay. It logs one warning. This follows the workspace icon store.

### 8. Store wiring

In `DesktopAppStore` (`apps/desktop/electron/application/app-store.ts`):

- The constructor creates the owner next to `WorkspaceIconOwner`. `onChanged` calls `this.refreshState()` and logs a failure, as the icon owner does. It adds the session event listener of Decision 3.
- `initialize()` is awaited where `this.workspaceIcons.initialize()` is.
- `refreshState` computes `pullRequestUnits` from `workspacesSnapshot.workspaces` and `sessionsSnapshot.sessions` (`hasUnarchivedThread`: some session with the same `workspaceId` and no `archivedAt`), calls `setUnits`, and passes `(path) => this.pullRequests.pullRequestsFor(path)` to `buildWorkspaceRecords`. That function passes the workspace's result to each `buildSessionRecord`, which adds `pullRequests` only when it is defined.
- The store has no dispose path. All owner timers call `unref()`, so they never keep the app alive. `dispose()` is for tests.

### 9. How a later consumer reads the data

No UI is built here. A later view (sidebar indicator, floating task summary TASK-244.1) reads the list from the state the renderer already has. It needs no new IPC channel, preload method or request.

- In the renderer, a thread's list is `session.pullRequests` on its `SessionRecord`, found under `state.workspaces[i].sessions` like any other thread field. It arrives with every state push and with `window.piApp.getState()`.
- `undefined` means unknown. It must be shown as unknown, never as "no pull request".
- `[]` means the app is sure there is none.
- Otherwise each item is a `PullRequestRecord` (`url`, `repository`, `number`, `state`), sorted by repository, then number. Counting per state or picking one is the consumer's job.
- Every thread of a task carries the same list, so a view can read it from the lead or from any worker.
- A later lifecycle rule in a runtime process cannot read renderer state. It would get a new runtime-to-main bridge call that returns `pullRequestsFor(path)`. That is not built here.

### 10. Tests

- `apps/desktop/tests/unit/pull-request-owner.spec.ts`: the owner with a fake `CommandRun` and a temporary user data folder; `pullRequestUnits` with temporary git repositories made with `git worktree add`; `createdPullRequestUrls`. Timing tests use the shortened `periodMs` and `minGapMs` from the scenarios and `idle()`.
- `apps/desktop/tests/core/task-pull-requests.spec.ts`, run by a new script `"test:core:task-pull-requests": "pnpm build && node scripts/run-core-spec.mjs apps/desktop/tests/core/task-pull-requests.spec.ts"` in `apps/desktop/package.json`. It follows `apps/desktop/tests/core/task-done-stand-down.spec.ts`: a git repository with `openspec/config.yaml`, a `git worktree add -b pi/ship` task folder with `.pi/task/state.json` = `{"stage":"build","taskName":"Ship it","change":"ship-it"}`, a fake `gh` on `PATH` with `PI_APP_TEST_EXACT_PATH=1`, `startStopWorkRig`, `startThreadFromSurface` for the lead, and `createChild` for the worker. The fake `gh` answers `pr list` with `[]`, `pr create` with `https://github.com/acme/widgets/pull/42`, `pr view` with `{"number":42,"url":"https://github.com/acme/widgets/pull/42","state":"OPEN","isDraft":false}`, and exits 1 for anything else. The worker's scripted reply is a `bash` call `gh pr create --fill`. Because `pr list` stays `[]`, the test proves the created source end to end. The test reads each thread's `SessionRecord` with `sessionOf` (`apps/desktop/tests/helpers/stop-work-rig.ts`), which calls `window.piApp.getState()` in the window: the same preload API and window projection the renderer uses. It polls with `expect.poll` and compares with `toEqual`, so a missing, wrong or late list fails the test. It does not look at the DOM.

## Spikes

1. `gh pr list --head <branch> --state all --json number,url,state,isDraft` in this worktree returns `[]` for a branch without a pull request (exit 0, 0.67 s), and for `pi/the-model-icons-ar-dc3b72` returns one item with `state: "MERGED"`, `isDraft: false` and a full `url` (0.97 s). gh 2.101.0.
2. `gh pr view https://github.com/jkirsteins/pi-gui/pull/57 --json number,url,state,isDraft` run from `/tmp`, outside any repository, works (exit 0, 0.52 s). A full URL does not need the folder's repository.
3. Every failure exits non-zero: `gh pr list` outside a repository (exit 1), an unknown pull request number (exit 1), bad credentials with `GH_TOKEN=bad` (HTTP 401, exit 1). The repository's 61 pull requests include one with `state: CLOSED` and `isDraft: true`, so state must win over draft.
4. Saved sessions in `~/.pi/agent/sessions`: 65 finished `bash` calls whose command contains `gh pr create`. Every tool result has the tool name `bash`, in Claude bridge sessions too (93 of the 101 files are `claude-bridge` sessions). Each of the 61 calls whose output has a pull request URL has exactly one, and the command test of Decision 3 matches all 61. The 4 commands it does not match (for example a `rg "gh pr create"` search) printed no URL. Only 1 of 59 sessions created more than one pull request.
5. `~/Library/Application Support/pi/worktrees` holds 94 worktrees; 91 have `.pi/task/state.json` (57 in done). The catalog shows 12 of them with an unarchived thread, which bounds the refresh set.
6. In a scratch repository: the primary checkout's `.git` is a folder and a `git worktree add` folder's `.git` is a file. `git branch --show-current` prints `pi/ship` there, and prints nothing with exit 0 on a detached HEAD.
7. Code reading: main subscribes to each thread when it is opened, started or created as a child (`ensureSessionSubscribed`; `app-store-orchestration.ts` subscribes children at creation), and `toolStarted.input` is the tool's arguments (`event.args`). The core test checks this end to end with a worker thread.

## Risks / Trade-offs

- `gh` missing or signed out: every task stays unknown. That is correct under the rules and costs one failing command per refresh.
- A pull request opened from another branch by a tool other than `bash` `gh pr create` (web, GitHub MCP) is not found. Spike 4 shows `gh pr create` is how agents open pull requests here.
- A `gh pr create` that prints other pull request URLs in the same command output adds those too. Spike 4 found no such case.
- Saved entries of removed worktrees are never pruned. Each entry is a few hundred bytes.
