## Context

The user wants the topbar to show whether the selected project's base branch matches its upstream. The user chose status only: no Pull and no Push buttons. The user wants minimal code and no code for fragile cases.

What exists today:

- `readBase(root, primaryBranch)` in `plugins/lifecycle/src/state.ts` gives the base branch. The desktop app already imports it in `apps/desktop/electron/workflows/app-store-workflows.ts`, so the package boundary allows it.
- `fetchBase(cwd, base)` in `app-store-workflows.ts` fetches `+refs/heads/<base>:refs/remotes/origin/<base>`. It is private. It has no timeout. It does not use `isolatedGitEnvironment`, so it inherits `GIT_*` variables and has no `GIT_TERMINAL_PROMPT=0`.
- `isolatedGitEnvironment()` in `apps/desktop/electron/platform/files/git-environment.ts` removes every inherited `GIT_*` variable and sets `GIT_OPTIONAL_LOCKS=0` and `GIT_TERMINAL_PROMPT=0`.
- Experimental switches are stored in localStorage with a change event, for example `apps/desktop/src/features/threads/quick-answers-preference.ts`.

## Goals / Non-Goals

Goals: one chip, one popover, one IPC call, counts from local refs, fetch only on popover open or Refresh, a hard fetch timeout, and no credential prompt.

Non-goals: any command that changes refs other than the fetch, polling, other projects, and remotes other than `origin` for the fetch.

## Spikes

All spikes ran in `/tmp/syncspike.*` with git on macOS, outside the worktree.

1. Counts for a pinned base that is not checked out. A clone on `main` with a tracking branch `jk`: `git rev-list --left-right --count 'jk...jk@{upstream}'` printed `0	0`. After a new commit on origin and `git fetch origin +refs/heads/jk:refs/remotes/origin/jk` it printed `0	1`. After two local commits on `jk` it printed `2	1`. Left is ahead, right is behind. Plain `@{upstream}` would use the checked-out branch, so the command must name the base twice. The lead also checked this in the user's real checkout: `jk...jk@{upstream}` printed `4	0` and `jk@{upstream}` was `origin/jk`.
2. The explicit refspec fetch updates `refs/remotes/origin/jk`, so `jk@{upstream}` sees the new commit. Result: confirmed (output `jk -> origin/jk`).
3. Hidden cases. A branch with no upstream: `git rev-list --left-right --count 'nou...nou@{upstream}'` exits 128 with "no upstream configured". A missing local branch exits 128. A folder that is not a git repository: `git rev-parse --abbrev-ref HEAD` exits 128. A single-branch clone with a configured `branch.jk.merge`: `jk@{upstream}` exits 128 with "not stored as a remote-tracking branch". So "any git command of the local read fails -> hidden" covers every hidden case with one rule.
4. Timeout. A remote `ssh://example.invalid/repo` with `core.sshCommand = sh -c 'sleep 30' --` and `execFile(..., { timeout: 1000 })`: git was killed after 1003 ms with `killed: true`, `signal: SIGTERM` and empty stderr. So the timeout message must come from our code, not from git.
5. No credential prompt. A local HTTP server that answers 401 with `WWW-Authenticate: Basic`, `credential.helper` set to empty, and the isolated environment: git exited 128 after 39 ms with `fatal: could not read Username for 'http://127.0.0.1:<port>': terminal prompts disabled`.
6. The same 401 result with `credential.helper` set to empty in the repository config instead of `-c`. A fetch from a path that does not exist exits 128 with `fatal: '<path>' does not appear to be a git repository`.
7. Fallback base. A clone checked out on `jk` with no `openspec/` folder and one local commit: `git rev-parse --abbrev-ref HEAD` printed `jk`, and `jk...jk@{upstream}` printed `1	0`.
8. Today's workflow fetch hangs. With origin set to the sleeping ssh remote, a plain `execFile` of the workflow's fetch command (no timeout) was still running after 5 s.
9. The test harness `launchDesktop` accepts `envOverrides`, so a core e2e test can put a logging `git` shim first on `PATH`. The main process runs `execFile("git", ...)`, so it resolves through `PATH`.

## Decisions

### Decision 1: One main-process module

Create `apps/desktop/electron/platform/files/base-branch-sync.ts`. It exports:

```ts
export const FETCH_TIMEOUT_MS = 30_000;

/** The project's base branch, or undefined when there is none or the folder is not a git repository. */
export async function readProjectBase(projectPath: string): Promise<string | undefined>;

/** Fetches `+refs/heads/<base>:refs/remotes/origin/<base>` with the isolated git environment and a timeout. Throws an Error with git's stderr, or "git fetch timed out after <N> s". */
export async function fetchBase(cwd: string, base: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<void>;

export async function readBaseSync(
  projectPath: string,
  options: { readonly fetch: boolean; readonly timeoutMs?: number },
): Promise<BaseSyncStatus | null>;
```

- `readProjectBase` runs `git rev-parse --abbrev-ref HEAD` in `projectPath` and passes the output to `readBase` from `plugins/lifecycle/src/state.ts`. It returns undefined when git fails.
- `fetchBase` uses `execFile` with `env: isolatedGitEnvironment()` and `timeout`. When the error has `killed === true`, it throws `new Error(\`git fetch timed out after ${Math.round(timeoutMs / 1000)} s\`)`. Otherwise it throws `new Error(stderr.trim() || error.message)`.
- `readBaseSync` steps: find the base (no base -> `null`); if `options.fetch`, call `fetchBase` and on success store `Date.now()` in a module `Map<string, number>` keyed by `projectPath`, on failure keep the error message; then run `git rev-parse --abbrev-ref <base>@{upstream}` and `git rev-list --left-right --count <base>...<base>@{upstream}`. If either fails, return `null`. Otherwise return the status.
- Every git call in the module uses `isolatedGitEnvironment()`.
- `app-store-workflows.ts` deletes its private `fetchBase` and imports the shared one. Its `baseOf` calls `readProjectBase` and keeps its error message when the result is undefined. This gives the workflow fetch the same timeout and environment. `createWorkflowOwner(host, options: { fetchTimeoutMs?: number } = {})` gains an optional second argument and passes `options.fetchTimeoutMs` to `fetchBase` in `startLeads`; `main.ts` keeps calling it with one argument, so production uses `FETCH_TIMEOUT_MS`. The argument exists so the unit test can use a 1000 ms timeout. A 30 s timeout is long enough for a single-branch fetch; a lead start that times out fails with a clear message, as other fetch failures do today.

Why one module: the rule "any failure of the local read hides the chip" needs no special code per case (spike 3).

### Decision 2: The result type and the IPC call

In `apps/desktop/contracts/ipc.ts`:

```ts
export interface BaseSyncStatus {
  readonly base: string;      // "jk"
  readonly upstream: string;  // "origin/jk"
  readonly ahead: number;
  readonly behind: number;
  readonly fetchedAt?: number; // ms since epoch of the last successful fetch in this app run
  readonly fetchError?: string; // set only when this call fetched and the fetch failed
}
```

- Channel `getBaseSync: "pi-gui:get-base-sync"`.
- `PiDesktopApi.getBaseSync(workspaceId: string, fetch: boolean): Promise<BaseSyncStatus | null>`. `null` means "hide the chip".
- The handler in `register-desktop-ipc.ts` validates with `expectNonEmptyString` and `expectBoolean`, resolves the path with `workspace.getWorkspacePath`, returns `null` for an unknown workspace, and calls `capabilities.getBaseSync(workspacePath, fetch)`. `main.ts` passes `getBaseSync: (path, fetch) => readBaseSync(path, { fetch })`.
- The fetch time lives in the main process, so it survives a renderer reload and a project switch.

### Decision 3: The switch

New file `apps/desktop/src/app/base-sync-preference.ts`, a copy of `quick-answers-preference.ts` with key `pi-gui:base-sync-chip`, event `pi-gui:base-sync-chip-change`, and exports `readBaseSyncChip`, `writeBaseSyncChip`, `useBaseSyncChip`. Default off.

Settings row in `settings-experimental-section.tsx`, after the quick answers row. English strings in `en.ts`:

- `settings.experimental.baseSync.title`: "Base branch sync status"
- `settings.experimental.baseSync.description`: "Show in the top bar whether the project's base branch is ahead of or behind origin. It fetches only when you open it."
- `settings.experimental.baseSync.label`: "Show base branch sync status"

Add matching keys to `zh-CN.ts`. Add the search words "sync", "origin", "ahead" and "behind" to the Experimental entry in `settings-sections.tsx`.

### Decision 4: The wording

New file `apps/desktop/src/app/base-sync-text.ts` with one pure function `baseSyncSentence(status: { base; upstream; ahead; behind }): string`. `commits(n)` is `"1 commit"` or `"<n> commits"`.

| State | Sentence |
| --- | --- |
| ahead 0, behind 0 | `Up to date with <upstream>.` |
| ahead N, behind 0 | `<base> has <commits(N)> not pushed to <upstream>.` |
| ahead 0, behind M | `<upstream> has <commits(M)> not in your local <base>.` |
| ahead N, behind M | `<base> and <upstream> have diverged. <base> has <commits(N)> not pushed, and <upstream> has <commits(M)> not in your local <base>.` |

The same sentence is the chip's `aria-label` and the popover's main text. So every state is in words, never only in colour or an icon.

### Decision 5: The chip and the popover

New file `apps/desktop/src/app/base-sync-chip.tsx`, component `BaseSyncChip({ api, workspaceId })`. `Topbar` renders it as the last child of `.topbar__title` when `useBaseSyncChip()` is true and `rootWorkspace` is set, with `workspaceId={rootWorkspace.id}`. Topbar renders nothing new and the component never mounts while the switch is off, so no git command runs.

- On mount and when `workspaceId` changes: `api.getBaseSync(workspaceId, false)`. A `null` result renders nothing.
- The chip is a `button` with `data-testid="base-sync-chip"`, `aria-haspopup="dialog"`, `aria-expanded`, and `aria-label={baseSyncSentence(status)}`. Content: `CheckIcon` in a `span` with `data-testid="base-sync-check"` when ahead and behind are 0. Otherwise, when ahead > 0, a `span` with `data-testid="base-sync-ahead"` holding `ArrowUpIcon` and the number; then, when behind > 0, a `span` with `data-testid="base-sync-behind"` holding `ArrowDownIcon` and the number. The icons are `aria-hidden`, so the span text is only the number. Add `ArrowDownIcon` to `apps/desktop/src/ui/icons.tsx` next to `ArrowUpIcon`.
- Click opens a popover with `role="dialog"` and `aria-label="Base branch sync"`, anchored under the chip. It closes on Escape and on an outside click, as `review-menu.tsx` does. Opening calls `api.getBaseSync(workspaceId, true)`.
- Popover content, top to bottom: the sentence (`data-testid="base-sync-sentence"`); the fetch error when the last call returned `fetchError`, as `Fetch failed: <message>` (`data-testid="base-sync-error"`, `role="alert"`); the fetch line (`data-testid="base-sync-fetched"`): `Fetching...` while a fetch runs, else `Last fetched at <new Date(fetchedAt).toLocaleTimeString()>`, else `Not fetched yet`; and a `Refresh` button that calls `api.getBaseSync(workspaceId, true)` and is disabled while a fetch runs.
- A fetch result replaces the shown status. When the result is `null`, the chip hides and the popover closes.
- A failed fetch still returns the local counts, so the chip keeps showing counts and the fetch time stays the last successful one.
- Styles go in `apps/desktop/src/styles/topbar.css`. The chip uses the muted text colour; no state uses colour alone.

### Decision 6: Tests

- Unit tests in `apps/desktop/tests/unit/base-branch-sync.spec.ts` build real temp repos: a bare `origin` with default branch `jk`, a seed clone that pushes `jk` and `main`, and a project cloned on `main` with `git branch --track jk origin/jk` and `openspec/lifecycle.json` set to `{"base":"jk"}`. Timeout test: origin URL `ssh://example.invalid/repo` and `core.sshCommand` `sh -c 'sleep 30' --`, `timeoutMs: 1000`. Prompt test: an in-test `http.createServer` that answers 401 with `WWW-Authenticate: Basic realm="x"`, origin URL pointing at it, and repo config `credential.helper` set to the empty string so no keychain helper answers.
- The workflow timeout test goes in the existing `apps/desktop/tests/unit/workflow-runner.spec.ts`, using its `makeRepo`, `fakeHost` and `record` helpers. It sets `openspec/lifecycle.json` to `{"base":"jk"}`, sets origin's URL to `ssh://example.invalid/repo` and `core.sshCommand` to `sh -c 'sleep 30' --`, and passes a `startLead` that records a call.
- Wording tests in `apps/desktop/tests/unit/base-sync-text.spec.ts`.
- Core e2e tests in `apps/desktop/tests/core/base-sync-chip.spec.ts` use the same repo layout and `addWorkspaceViaIpc`. The switch-off test launches with `envOverrides: { PATH: "<shimDir>:<PATH>", BASE_SYNC_GIT_LOG: "<log file>" }`. The shim `<shimDir>/git` is `#!/bin/sh` that appends `"$*"` to `$BASE_SYNC_GIT_LOG` and then `exec`s the absolute path of the real git (found with `command -v git` when the test starts).

## Risks / Trade-offs

- [The fetch always uses `origin`] -> If the base tracks another remote, the fetch does not move the upstream, and the counts stay local. The popover still names the real upstream. This keeps the code small, as the user asked.
- [Counts can be stale between fetches] -> The popover always shows the fetch time, and `Not fetched yet` until the first fetch in this app run.
- [Concurrent fetches from Refresh] -> Refresh is disabled while a fetch runs.
- [The workflow fetch now times out after 30 s] -> A hung network used to block a lead start forever. It now fails with a message.

## Open Questions

None.
