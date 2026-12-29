# task-pull-requests Specification

## Purpose

Lets the app know, with high confidence, every pull request of a lifecycle task and the state of each one, say "unknown" whenever it is not sure, and give that data to the renderer for later views.

## Requirements

### Requirement: Only lifecycle tasks are tracked

The app SHALL track a folder only when it is a linked git worktree (its `.git` is a file) that has lifecycle task state. The app SHALL look up a tracked folder only while it has at least one unarchived thread. Every thread in a folder that is not tracked SHALL report its pull requests as unknown, and the app SHALL run no `gh` command for it.

#### Scenario: Only task worktrees are tracked

- **WHEN** the tracked folders are worked out for a primary checkout that has task state, a linked worktree without it, a linked worktree with it whose threads are all archived, and a linked worktree with it that has one unarchived thread, and the owner is then asked for the pull requests of each folder
- **THEN** only the last two worktrees are tracked, only the last one is looked up, and the primary checkout and the worktree without state report unknown without any `gh` command having run for them
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/pull-request-owner.spec.ts --grep "only task worktrees are tracked"`

### Requirement: No pull request is reported only when the app is sure

For a tracked folder the app SHALL report its pull request list only after a lookup of the pull requests whose head is the folder's branch has succeeded and the state of every pull request in the list is known. Otherwise it SHALL report unknown. An empty list SHALL mean that the lookups succeeded and found no pull request. A failed lookup, a missing `gh`, or a lookup that never ran SHALL never produce an empty list.

#### Scenario: A task is unknown until its lookups succeed

- **WHEN** a tracked folder is refreshed while `gh` fails, then refreshed while `gh pr list` returns `[]`, then gets a created pull request URL while `gh pr view` fails, then is refreshed while `gh pr view` returns that pull request as open
- **THEN** the folder reports unknown, then an empty list, then unknown, then a list with that one pull request in the state open
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/pull-request-owner.spec.ts --grep "a task is unknown until its lookups succeed"`

#### Scenario: A failed refresh keeps the last known list

- **WHEN** a tracked folder reports pull request #7 as open, and the next refresh fails because `gh` exits non-zero
- **THEN** the folder still reports pull request #7 as open, not unknown and not an empty list
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/pull-request-owner.spec.ts --grep "a failed refresh keeps the last known list"`

### Requirement: Every pull request of a task is listed with its own state

The list of a tracked folder SHALL hold every pull request whose head is the folder's branch and every pull request whose URL a `gh pr create` command in the folder printed, each once. Each pull request SHALL carry its URL, its repository as `owner/name`, its number, and one state: `merged` or `closed` when GitHub says so, `draft` when it is open and a draft, and `open` otherwise. The list SHALL be sorted by repository, then by number.

#### Scenario: Branch and created pull requests are listed with their own states

- **WHEN** a tracked folder on branch `pi/ship` is refreshed, `gh pr list --head pi/ship` returns `acme/widgets` #7 as MERGED and #8 as OPEN with `isDraft` true, and the folder has the created URLs of `acme/widgets` #8 and `acme/docs` #3, for which `gh pr view` returns CLOSED with `isDraft` true
- **THEN** the folder reports exactly three pull requests in this order: `acme/docs` #3 closed, `acme/widgets` #7 merged, `acme/widgets` #8 draft
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/pull-request-owner.spec.ts --grep "branch and created pull requests are listed with their own states"`

### Requirement: Created pull requests are read from gh pr create output

The app SHALL take as created every pull request URL in the output of a finished `bash` tool call whose command runs `gh pr create`, in any thread whose folder is tracked. A command runs `gh pr create` when the word `gh`, optionally followed by `-R <repo>`, `--repo <repo>` or `--repo=<repo>`, is followed by `pr create`, and `gh` starts the command or follows a space, tab, newline, `;`, `&`, `|` or `(`. A URL is `https://<host>/<owner>/<name>/pull/<number>`.

#### Scenario: Pull request URLs are taken only from gh pr create commands

- **WHEN** the URLs are read from: `gh pr create --fill` with output ending in `https://github.com/acme/widgets/pull/42`; `cd app && gh -R acme/docs pr create --title x` with output `https://github.com/acme/docs/pull/3`; `gh pr create --fill` with output `a pull request for branch "pi/ship" into branch "main" already exists:` followed by `https://github.com/acme/widgets/pull/41`; `rg "gh pr create" logs` with output `https://github.com/acme/widgets/pull/40`; and `gh pr view 42` with output `https://github.com/acme/widgets/pull/42`
- **THEN** the results are, in order, `acme/widgets` #42, `acme/docs` #3, `acme/widgets` #41, nothing, and nothing
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/pull-request-owner.spec.ts --grep "pull request urls are taken only from gh pr create commands"`

### Requirement: What the app knows survives a restart

The app SHALL save the created URLs, the last successful lookups and the known states of each tracked folder in its user data folder. After a restart it SHALL report the saved list before any new lookup has run, even when `gh` now fails.

#### Scenario: Saved results are known at launch

- **WHEN** a tracked folder reports `acme/widgets` #42 as open, and a new owner is started on the same user data folder with a `gh` that always fails
- **THEN** right after loading, before and after its first refresh, the new owner reports `acme/widgets` #42 as open for that folder
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/pull-request-owner.spec.ts --grep "saved results are known at launch"`

### Requirement: Pull requests are refreshed on clear triggers and with bounded cost

The app SHALL refresh a looked-up folder when it first sees the folder after launch, right away when a new created URL is recorded for it, when a thread in it finishes a run, and every 10 minutes. A folder SHALL be refreshed at most once a minute by run ends; a run end inside that minute SHALL cause one refresh when the minute is over. At most two refreshes SHALL run at the same time. A created pull request already known as merged SHALL not be looked up again.

#### Scenario: Refresh triggers

- **WHEN** an owner with a 10-minute period shortened to 1500 ms and a one-minute gap shortened to 500 ms is given one looked-up folder, then sees three run ends of a thread in that folder within 100 ms, then, once the refresh for those run ends has finished, gets a new created URL for the folder, and is then left alone until 2000 ms after it started
- **THEN** `gh pr list` runs exactly four times: once for the launch, once for the three run ends together and not earlier than 500 ms after the launch refresh started, once within 200 ms after the created URL was recorded, and once for the period
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/pull-request-owner.spec.ts --grep "refresh triggers"`

#### Scenario: Lookups are bounded

- **WHEN** five looked-up folders are given to an owner whose `gh` answers only after a delay, and later one folder whose created pull request is known as merged is refreshed again
- **THEN** never more than two `gh` commands run at the same time, every folder is refreshed once, and the second refresh runs `gh pr list` but no `gh pr view` for the merged pull request
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/pull-request-owner.spec.ts --grep "lookups are bounded"`

### Requirement: Every thread's state carries its folder's pull requests

Each thread's record in the state the renderer receives through `window.piApp.getState()` SHALL carry its folder's pull request list as `pullRequests`. The field SHALL be absent when the list is unknown, and an empty array when the app is sure there is none. Every thread of a tracked folder SHALL carry the same list. Each item SHALL have `url`, `repository`, `number` and `state`.

#### Scenario: A worker's new pull request reaches the lead's state

- **WHEN** the app runs on a lifecycle task worktree on branch `pi/ship` with a lead thread and a worker thread started by it, and a fake `gh` returns `[]` for `gh pr list`, prints `https://github.com/acme/widgets/pull/42` for `gh pr create`, and returns that pull request as OPEN and not a draft for `gh pr view`; and the worker then runs `gh pr create --fill` in its `bash` tool
- **THEN** before the worker's command the lead's record from `window.piApp.getState()` has `pullRequests` equal to `[]`; afterwards the lead's and the worker's records both have `pullRequests` equal to `[{ url: "https://github.com/acme/widgets/pull/42", repository: "acme/widgets", number: 42, state: "open" }]`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-pull-requests --grep "a worker's new pull request reaches the lead's state"`

### Requirement: The app pushes a thread's pull requests to its extensions

When a thread's session starts and at the end of every run, the app's orchestration extension SHALL ask main for the thread folder's pull requests, waiting at most 2 seconds. When main knows them, it SHALL emit them as `pi-gui:pull-requests` with the thread's session id on pi's event bus, before the run settles. Otherwise it SHALL emit nothing and SHALL not fail the run.

#### Scenario: The orchestration extension pushes the thread's pull requests

- **WHEN** `createOrchestrationRuntimeExtension` is loaded into a fake `pi` that uses pi's `createEventBus`, with a fake bridge whose `pullRequests` returns `[{ url: "https://github.com/acme/widgets/pull/21", repository: "acme/widgets", number: 21, state: "open" }]` after a short delay, and a listener records every `pi-gui:pull-requests` event
- **AND** `session_start` is fired for session id "s", and the test waits; then the `agent_end` handler is called and its promise awaited
- **AND** the same is done with a bridge that returns `undefined`, and with a bridge that rejects
- **THEN** with the first bridge the listener got `{ sessionId: "s", pullRequests: [that record] }` once after `session_start`, and once more before the `agent_end` handler's promise resolved
- **AND** the bridge was called with an abort signal each time
- **AND** with the other two bridges the listener got nothing, and the `agent_end` handler's promise resolved
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/pull-request-push.spec.ts -g "the orchestration extension pushes the thread's pull requests"`

#### Scenario: The merge card in the app shows the pull request the app tracks

- **WHEN** the desktop app opens a task worktree in the monitor stage with summary "Ships it.", the real lifecycle plugin, a scripted model, and a fake `gh` first on `PATH`
- **AND** the fake `gh` answers `gh pr list` with `[{"number":21,"url":"https://github.com/acme/widgets/pull/21","state":"OPEN","isDraft":false}]` and every other call with a ready pull request numbered 21
- **AND** the user starts a lead thread, the test waits until the lead's record from `window.piApp.getState()` has `pullRequests` with that pull request, and the user sends one more message
- **THEN** after the reply to that message, the merge card "PR #21 is ready. Merge it?" shows, and the open question record "PR #21 is ready. Merge it?" in the transcript shows in its body a link with the text "#21" and the address "https://github.com/acme/widgets/pull/21", and the text "Ships it."
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/merge-card.spec.ts -g "the merge card shows the pull request the app tracks"`
