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

## Review fix round 1

Review of draft PR #62 at `6194bdfd`. All 8 findings were checked against the code and accepted. No scenario text changes: every fix makes the code or a test do what the approved scenarios and requirements already say. All product edits are in `apps/desktop/electron/pull-requests/`. All test edits are in `apps/desktop/tests/unit/pull-request-owner.spec.ts`. Nothing under `apps/desktop/src/` changes.

### R1.1 A new created URL publishes its effect at once

Checked: `recordCreated` (`pull-request-owner.ts`, around line 168) appends the URL and never calls `onChanged`. `refresh` computes `before` after the append, so when the view fails, `before` and the result are both `undefined` and nothing is published. The renderer keeps showing `[]` while the owner says unknown. That breaks the requirement "Every thread's state carries its folder's pull requests" (absent when unknown).

Fix, in `recordCreated(path, urls)`:

1. If `urls` has no new URL, return, as today.
2. Before the append, take `const before = JSON.stringify(this.pullRequestsFor(path));`.
3. Append the new URLs and save, as today.
4. If `!this.units.has(path)`: call `this.options.onChanged()` and return. This is R1.2's trigger.
5. Otherwise, if `JSON.stringify(this.pullRequestsFor(path)) !== before`, call `this.options.onChanged()`. Then, if the unit has `refresh: true`, call `this.enqueue(path)` as today.

`refresh` stays as it is.

Test: new test "a new created url is published as unknown at once". Set up an owner with `onChanged` counting calls and `fake.answers.list = []`. Call `setUnits([{ path: FOLDER, refresh: true }])`, `await owner.idle()`, and check that `pullRequestsFor(FOLDER)` is `[]`. Store the call count, set `fake.answers.views.set(W42, "fail")`, and call `created(owner, FOLDER, W42)`. Synchronously, before any `await`, check that the count went up by one and that `pullRequestsFor(FOLDER)` is `undefined`. Then `await owner.idle()` and check that `pullRequestsFor(FOLDER)` is still `undefined`. This fails before the fix because the count does not change.

### R1.2 A pull request created on a new task's first run is not lost

Checked: `observe` returns early when `path` is not in `this.units`. Units only change in `setUnits`, which a full `refreshState` calls. The lifecycle plugin writes `.pi/task/state.json` in its `input` handler, after the app's last refresh and before the first tool call. So a `gh pr create` on the first run is dropped, and with it the only record of a pull request from another branch or repository.

Fix: record created URLs for any folder, and let the next state refresh find the unit.

- In `created-urls.ts`, export `runsGhPrCreate(command: string): boolean` (the `GH_PR_CREATE` test). `createdPullRequestUrls` uses it.
- In `observe(path, event)`:
  - Return early only when `!this.usable`.
  - `toolStarted`: store `callId -> command` only when `commandOf(...)` gives a command and `runsGhPrCreate(command)` is true. Do this for any `path`.
  - `toolFinished`: unchanged. It calls `recordCreated(path, ...)` for any `path`.
  - `runCompleted` / `runFailed`: call `queueAfterRun(path)` only when `this.units.get(path)?.refresh`, as today.
- `recordCreated` for a path that is not a unit stores the URL and calls `onChanged` (R1.1 step 4). The store's `onChanged` runs `refreshState`, which runs `pullRequestUnits`. The state file exists by then, so `setUnits` finds the unit for the first time and queues it (launch trigger). That refresh views the recorded URL.
- Folders that are really not tracked get a saved `createdUrls` entry and one extra state refresh per created pull request. They still report unknown and run no `gh`, as the requirement "Only lifecycle tasks are tracked" says.

Test: new test "a pull request created before its folder is tracked is kept". Set `fake.answers.list = []` and `fake.answers.views.set(W42, prJson(W42, "OPEN"))`. Use an owner whose `onChanged` counts calls and that has no units. Call `created(owner, FOLDER, W42)`. Check that the count is 1, that `fake.calls` is empty, and that `pullRequestsFor(FOLDER)` is `undefined`. Then call `setUnits([{ path: FOLDER, refresh: true }])` and `await owner.idle()`. Check that `pullRequestsFor(FOLDER)` equals `[record(W42, "open")]` and that one view call ran for W42. This fails before the fix because the URL is dropped and the list is `[]`.

### R1.3 Eligibility is checked when a lookup starts

Checked: the gap timer callback and the queue never look at `this.units` again. A folder that was removed, or whose threads are all archived, still runs `gh`. That breaks "looks up a tracked folder only while it has at least one unarchived thread".

Fix, in `pump()`:

- After `const path = this.queue.shift()!;`, add `if (!this.units.get(path)?.refresh) continue;`. Every path into a lookup goes through `pump`: the gap timer, the period, a created URL, a rerun and the launch.
- Move the code that resolves `idleWaiters` out of the `finally` block to the end of `pump()`: after the loop, if `this.queue.length === 0 && this.running.size === 0`, resolve and clear the waiters. The `finally` block keeps `running.delete`, the rerun `enqueue`, and the call to `pump()`. Without this move, `idle()` would hang when the last queued item is skipped.

Test: new test "a folder that is no longer looked up starts no lookup", in two parts.

- Gap timer: use the mock clock of R1.8, with `minGapMs: 500`. Call `setUnits([{ path: FOLDER, refresh: true }])` and `await owner.idle()`, which gives 1 list call. Call `observe(FOLDER, runEnd)` (this arms the timer), then `setUnits([{ path: FOLDER, refresh: false }])`, `tick(500)` and `await owner.idle()`. The list call count is still 1.
- Queue: use real timers and a fake with no delay. Call `setUnits` for `/tasks/t1`, `/tasks/t2` and `/tasks/t3`, all with `refresh: true`. In the same synchronous block, call `setUnits` for only t1 and t2. Then `await owner.idle()`. There is no call with `cwd` `/tasks/t3`.

Both parts fail before the fix.

### R1.4 The saved file is validated at the boundary

Checked: `decodeSavedFile` accepts any string as a created URL or a lookup URL, an empty branch, any `checkedAt`, and `pullRequests` entries whose repository and number do not match their URL key. `refresh` then passes a saved `createdUrls` string to `gh pr view` as its selector. An empty branch lookup reports `[]` with no successful lookup behind it. That breaks the unknown/none rule and the architecture rule to validate external data at the persistence boundary.

Fix, in `decodeSavedFile`. Any violation rejects the whole file, so the owner is turned off and never writes, as design Decision 7 says.

- Every folder key satisfies `isAbsolute` from `node:path`.
- Every `createdUrls` item and every `branchLookup.urls` item satisfies `parsePullRequestUrl(item) !== undefined`, which only accepts a full `https://<host>/<owner>/<name>/pull/<n>`.
- `branchLookup.branch` is a non-empty string with no leading or trailing whitespace.
- Every `checkedAt`, in folders and in pull requests, satisfies `isIsoTime(v)`: `typeof v === "string" && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v`. Add it as a local function.
- Every `pullRequests` key satisfies `parsePullRequestUrl(key)`, and the entry's `repository` and `number` equal the key's parsed values.

Test: new test "an invalid saved file turns the owner off". For each of these three files:

1. `{"version":1,"folders":{"/tasks/ship":{"createdUrls":["not-a-pr-url"]}},"pullRequests":{}}`
2. `{"version":1,"folders":{"/tasks/ship":{"createdUrls":[],"branchLookup":{"branch":"","urls":[],"checkedAt":"not-a-date"}}},"pullRequests":{}}`
3. `{"version":1,"folders":{},"pullRequests":{"https://github.com/acme/widgets/pull/7":{"repository":"acme/widgets","number":8,"state":"open","checkedAt":"2026-12-09T10:00:00.000Z"}}}`

write the file as `pull-requests.json` in a new temporary user data folder and run `makeOwner` on it. Call `setUnits([{ path: "/tasks/ship", refresh: true }])` and `await owner.idle()`. Check that `pullRequestsFor("/tasks/ship")` is `undefined`, that `fake.calls` is empty, and that the file's bytes are unchanged. Files 1 and 2 fail before the fix.

### R1.5 A view in gh's spelling of the URL is accepted

Checked: `parsePullRequestItem(value, url)` rejects a view whose `url` is not exactly the recorded string. Spike: `gh pr view https://github.com/jkirsteins/PI-GUI/pull/62 --json number,url` exits 0 and returns `.../jkirsteins/pi-gui/pull/62`. A repository rename does the same. Such a task stays unknown forever. The approved design (Decision 4) never asked for exact equality.

The reviewer suggested storing the result under the recorded URL. That is rejected: the branch lookup returns gh's spelling, so the same pull request would then be listed twice. Instead, the created URL takes gh's spelling.

Fix, in `refresh`, in the loop over `createdUrls`:

- Parse the answer with `parsePullRequestItem(value)`. Remove its `expectedUrl` parameter and the equality check.
- If `item.known.number !== parsePullRequestUrl(url)!.number`, treat it as a failed view (throw inside the existing `try`).
- If `item.url !== url`: replace `url` in `entry.createdUrls` with `item.url`. If `item.url` is already in the list, remove `url` instead.
- Store the state with `this.known.set(item.url, ...)`. Leave any saved `known` entry for the old spelling as it is; nothing lists it any more.

Test: new test "a created pull request is kept under gh's spelling of its url". Let `const W42_CASE = "https://github.com/acme/Widgets/pull/42"`. Set `fake.answers.list = []` and `fake.answers.views.set(W42_CASE, prJson(W42, "OPEN"))`; the answer carries the lower-case URL. Call `setUnits`, `created(owner, FOLDER, W42_CASE)` and `await owner.idle()`. The list is `[record(W42, "open")]`. Then set `fake.answers.list = [prJson(W42, "OPEN")]`, call `observe(FOLDER, runEnd)` and `await owner.idle()`. The list is still exactly `[record(W42, "open")]`. The first check fails before the fix (it is `undefined`).

### R1.6 The branch-and-created test proves the head and the number order

Checked: the fake answers `gh pr list` for any head, and the branch items already arrive in number order. A wrong `--head` or a missing number tie-break passes.

Fix, in the test "branch and created pull requests are listed with their own states":

- Return the branch items in reverse order: `fake.answers.list = [prJson(W8, "OPEN", true), prJson(W7, "MERGED")]`.
- After `await owner.idle()`, add: `expect(fake.listCalls().map((call) => call.args)).toEqual([["pr", "list", "--head", "pi/ship", "--state", "all", "--limit", "100", "--json", "number,url,state,isDraft"]]);`.

The expected list stays `[D3 closed, W7 merged, W8 draft]`. Without the number tie-break, the stable sort keeps W8 before W7 and the test fails. With a different head, the args check fails.

### R1.7 The unknown-until test proves the first view ran and failed

Checked: nothing in the test shows that the first `gh pr view` ran. Skipping it also gives `undefined`.

Fix, in the test "a task is unknown until its lookups succeed": right after the third `await owner.idle()` (the step with the failing view), add `expect(fake.viewCalls().map((call) => call.args)).toEqual([["pr", "view", W42, "--json", "number,url,state,isDraft"]]);`. After the fourth step add `expect(fake.viewCalls()).toHaveLength(2);`.

### R1.8 The refresh-triggers test uses a controlled clock

Checked: the test only shows a fourth list call between about 1490 ms and 2000 ms. An interval 350 ms too long passes.

Fix: rewrite the test "refresh triggers" with Node's built-in mock timers. No new dependency is needed. Spike: under Node 26.4.0, `mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 0 })` from `node:test` works in a plain Node process. It runs `unref()` timers, fires a 1500 ms interval at exactly `Date.now() === 1500` and not at 1499, and does not mock `setImmediate`.

- `import { mock } from "node:test";`. Enable as above before `makeOwner`, because `initialize` starts the interval. Use `try { ... } finally { owner.dispose(); mock.timers.reset(); }`.
- Use `const flush = () => new Promise((resolve) => setImmediate(resolve));`. Do not use `expect.poll` or `wait` in this test, because both use the mocked `setTimeout`.
- Make the owner with `periodMs: 1500` and `minGapMs: 500`, and set `fake.answers.views.set(W42, prJson(W42, "OPEN"))`.
- Steps and checks, with `at` from the mocked `Date.now()`:
  1. `setUnits([{ path: FOLDER, refresh: true }])`, `await owner.idle()`: 1 list call, at 0.
  2. `observe(FOLDER, runEnd)` three times, then `tick(499)` and `flush()`: still 1 call. Then `tick(1)` and `await owner.idle()`: 2 calls, the second at 500.
  3. `created(owner, FOLDER, W42)`, `await owner.idle()`: 3 calls, the third at 500.
  4. `tick(999)` (now 1499), `flush()`: still 3. `tick(1)` (now 1500), `await owner.idle()`: 4 calls, the fourth at 1500.
  5. `tick(500)` (now 2000), `flush()`: still exactly 4.
- The R1.3 gap-timer part uses the same setup.

### R1 verification

Run every scenario's "Verified by" command, the whole file `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/pull-request-owner.spec.ts --repeat-each 5`, `pnpm --filter @pi-gui/desktop run typecheck`, `pnpm --filter @pi-gui/desktop run test:core:task-pull-requests`, and `openspec validate track-task-pull-requests --strict`. Then commit and push.

## Review fix round 2

This round reviews PR #62 at `31afda9e`. Both findings were checked against the code and accepted. No scenario text changes. Product edits go in `apps/desktop/electron/pull-requests/pull-request-owner.ts` and `units.ts`. Test edits go in `apps/desktop/tests/unit/pull-request-owner.spec.ts`.

### R2.1 Check that a folder is a task before saving its created URL

Checked: `recordCreated` calls `folderEntry(path)` and `save()` before it knows whether `path` is a lifecycle task. A `gh pr create` in an ordinary folder is written to `pull-requests.json`. That goes against the requirement "Only lifecycle tasks are tracked". The round 1 plan (R1.2) allowed this write. This round withdraws that part of R1.2.

Fix. The first-run event is still kept, because the folder is checked on disk at the moment the URL arrives:

- In `units.ts`, export `isTaskFolder(path: string): Promise<boolean>`. It holds the two checks that exist today: `.git` is a file, and `.pi/task/state.json` is a file. `pullRequestUnits` uses it.
- In the owner, rename the current body of `recordCreated` to `private addCreated(path, urls)`, and drop its `if (!this.units.has(path)) { ... }` branch. What stays: filter to new URLs, take `before`, push, save, call `onChanged` if the list changed, and enqueue if the unit has `refresh: true`.
- Write a new `recordCreated(path, urls)`:
  - If `urls.length === 0`, return.
  - If `this.units.has(path)`, call `this.addCreated(path, urls)` and return.
  - Otherwise start `const check = isTaskFolder(path).then((task) => { if (!task) return; this.addCreated(path, urls); this.options.onChanged(); }).finally(() => this.checks.delete(check));` and add it to a new field `private readonly checks = new Set<Promise<void>>()`.
  - Nothing is written, and `onChanged` is not called, unless the check passes. The `onChanged` call makes the store run `refreshState`. That finds the unit, and the launch trigger looks up the URL, as in R1.2.
- `idle()` also waits for the checks. It becomes `async idle(): Promise<void> { while (this.checks.size > 0) await Promise.all([...this.checks]); if (this.queue.length === 0 && this.running.size === 0) return; await new Promise<void>((resolve) => this.idleWaiters.push(resolve)); }`.

Tests:

- Add a helper `async function taskRepo(): Promise<{ primary: string; worktree: string }>`. It builds a temporary primary repository and one `git worktree add` folder with `.pi/task/state.json`, the same way "only task worktrees are tracked" builds its folders. That test can use the helper too.
- Change the test "a pull request created before its folder is tracked is kept" to use `taskRepo().worktree` instead of `FOLDER`. After `created(...)`, call `await owner.idle()` before the checks. The checks stay as they are: one `onChanged`, no command, and unknown. Then call `setUnits` and `await owner.idle()`. The list is `[record(W42, "open")]` and one view ran. Then read `pull-requests.json` and check that `folders[worktree].createdUrls` equals `[W42]`.
- New test "a pull request created in an ordinary folder is not saved". Use `taskRepo().primary` (a git repository with no state file) and a plain `mkdtemp` folder. Make the owner with an `onChanged` counter and no units. Call `created(owner, folder, W42, <different callId>)` for each folder, then `await owner.idle()`. Check that the counter is 0, `fake.calls` is empty, `pullRequestsFor` is `undefined` for both folders, and `<userDataDir>/pull-requests.json` does not exist. This fails before the fix: the counter is 2.

### R2.2 A view of a different repository is not accepted

Checked: `refresh` accepts a view whose number matches, in any repository. It then replaces the recorded URL. The reviewer's probe recorded `acme/docs` #42, got back `acme/widgets` #42, and published `acme/widgets` #42 as open.

Rule: accept a view only when its URL equals the recorded URL, ignoring upper and lower case. GitHub treats host, owner and repository names without regard to case. The `/pull/<number>` part has no letters to differ in. Both URLs have already passed `parsePullRequestUrl`.

Fix, in `refresh`: replace `if (item.known.number !== parsePullRequestUrl(url)?.number) throw ...` with `if (item.url.toLowerCase() !== url.toLowerCase()) throw new Error("wrong pull request");`. The rest of R1.5 stays: a different spelling replaces the recorded URL, and duplicates are dropped.

Renamed or moved repositories. Spike: `gh pr view https://github.com/mozilla/rust/pull/10000 --json number,url` returns `https://github.com/rust-lang/rust/pull/10000`. It is the same pull request under a new owner. With this rule, that view is rejected. So the created pull request stays unknown, and the task's whole list stays unknown (absent) for as long as the old URL is recorded, which in practice is the rest of the task. Trade-off: this follows the rule "unknown unless sure" and never shows a wrong list, at the cost of losing a task's list in a rare event (a repository renamed or moved while a task has a pull request in it). A rename-aware rule would make one extra call, `gh api repos/<owner>/<name> --jq .full_name`, to confirm where the old name now points. It was not taken, to keep the fix small.

Test: new test "a view of another repository leaves the created pull request unknown". Let `const D42 = "https://github.com/acme/docs/pull/42"`. Set `fake.answers.list = []` and `fake.answers.views.set(D42, prJson(W42, "OPEN"))`. Call `setUnits([{ path: FOLDER, refresh: true }])`, `created(owner, FOLDER, D42)` and `await owner.idle()`. `pullRequestsFor(FOLDER)` is `undefined`. Then call `observe(FOLDER, runEnd)` and `await owner.idle()`. The last view call's args are `["pr", "view", D42, "--json", "number,url,state,isDraft"]`, which shows the recorded URL was not replaced. The first check fails before the fix. The existing test "a created pull request is kept under gh's spelling of its url" (case-only difference) must still pass.

### R2 verification

Run every scenario's "Verified by" command, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/pull-request-owner.spec.ts --repeat-each 5`, `pnpm --filter @pi-gui/desktop run typecheck`, `pnpm --filter @pi-gui/desktop run test:core:task-pull-requests`, and `openspec validate track-task-pull-requests --strict`. Then commit and push.

## Review fix round 3

This round reviews PR #62 at `9fd50802`. The finding was checked against the code and accepted. `idle()` (`pull-request-owner.ts`, line 167) waits for `checks` only once, before it waits for the queue. A folder check that starts while it waits for the queue is missed. So `idle()` can resolve while that check is still running. That breaks the method's own contract: "Resolves when nothing is queued, running or being checked." Only tests call `idle()`, but every owner test relies on it, so this would make those tests flaky. No scenario text changes.

### R3.1 `idle()` checks everything again after each wait

Fix, in `apps/desktop/electron/pull-requests/pull-request-owner.ts`, replace the body of `idle()` with a loop:

```ts
async idle(): Promise<void> {
  for (;;) {
    if (this.checks.size > 0) {
      await Promise.all([...this.checks]);
      continue;
    }
    if (this.queue.length === 0 && this.running.size === 0) return;
    await new Promise<void>((resolve) => this.idleWaiters.push(resolve));
  }
}
```

Nothing else changes.

Test: add a new test "idle waits for a folder check that starts while a refresh runs" to `apps/desktop/tests/unit/pull-request-owner.spec.ts`.

- Build a fake `run` in the test. Use `let release!: () => void; const gate = new Promise<void>((resolve) => (release = resolve));`. For `git`, the fake does `await gate` and then returns `"pi/ship\n"`. For `gh`, it throws. So the refresh fails and saves nothing, and it ends within microtasks once the gate opens.
- Make the owner with an `onChanged` counter. Call `setUnits([{ path: FOLDER, refresh: true }])`. The refresh now waits on `git`.
- `const done = owner.idle();`
- With `const { worktree } = await taskRepo();` made before the owner, call `created(owner, worktree, W42)` in the same synchronous block, then `release()`.
- `await done;` then `expect(changes).toBe(1)`.

Why it fails before the fix: the folder check waits on real `stat` calls in the thread pool. The failed refresh finishes within microtasks, so `pump()` wakes the waiter first and `changes` is 0. After the fix, `idle()` sees the check, waits for it, and `changes` is 1.

### R3 verification

Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/pull-request-owner.spec.ts --repeat-each 5`, `pnpm --filter @pi-gui/desktop run typecheck`, and every scenario's "Verified by" command. Then commit and push.
