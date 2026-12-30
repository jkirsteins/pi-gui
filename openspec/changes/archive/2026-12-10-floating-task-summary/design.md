# Design

## Context

See proposal.md for why. Almost every fact the card shows is already in the window's state. Only the changed-files count needs main.

| Fact              | Where the renderer finds it today                                                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local or Worktree | `WorkspaceRecord.kind` of the selected workspace (`"primary"` or `"worktree"`). The new-thread picker uses the same words.                                                                        |
| Repository        | `rootWorkspace.name` (already the topbar's first label).                                                                                                                                          |
| Branch            | `selectedWorktree?.branchName ?? selectedWorkspace.branchName` (`App.tsx` already derives `selectedWorktree`). A primary workspace record had no `branchName` before this change; see Decision 9. |
| Worktree name     | `selectedWorktree?.name ?? selectedWorkspace.name`, for `kind === "worktree"` only. Same rule as `checkoutLabel` in `topbar.tsx`.                                                                 |
| Cost              | `snapshot.sessionUsageBySession["<workspaceId>:<sessionId>"]`, fields `totals.cost` and `subscription`. The context meter reads the same entry.                                                   |
| Turns             | The selected thread's transcript (`activeTranscript` in `App.tsx`): items with `kind === "message"` and `role === "user"`.                                                                        |
| Task ID, stage    | `splitStageTitle(title)` from `apps/desktop/src/features/threads/stage-title.ts`, on the lead's title. Parents come from `snapshot.childThreadLinks`.                                             |
| Pull requests     | `SessionRecord.pullRequests` (see `openspec/specs/task-pull-requests/spec.md` and Decision 9 of the archived `track-task-pull-requests` design).                                                  |
| Task thread       | `selectedWorkspace.kind === "worktree" && selectedWorkspace.usesOpenSpec`. `usesOpenSpec` is computed from the folder itself (`app-store-utils.ts:155`).                                          |

## Goals / Non-Goals

**Goals:**

- One card, read only, that is correct for plain threads, task leads and task workers.
- No new state field and no new data saved to disk. One new narrow request for the changed files.

**Non-Goals:**

- Remote execution. The app has no remote or cloud environment today (no code path or setting for it). The Environment row shows "Local" or "Worktree" only.
- Live refresh of the changed-files count while the card stays open.
- Translation. Like the topbar and the context meter, the card uses English literals. `apps/desktop/src/i18n/AGENTS.md` lists every surface outside Settings as English.

## Decisions

### 1. What makes a thread a task thread

A task thread is a thread in a worktree workspace whose folder has `openspec/config.yaml`. This is the rule the new-thread Spec / Plan choice uses (`task-kind-choice.ts`), and the lifecycle plugin writes `.pi/task/state.json` on the first message of such a thread.

Alternative rejected: "the thread's title, or a parent's title, carries a stage". The lifecycle names the lead `[Stage] ...` only once the task has a name, which happens when the lead leaves discuss. During the whole discuss stage the card would then hide WORK and PULL REQUESTS. Alternative rejected: "`pullRequests !== undefined`". Unknown must still show the section.

### 2. Task ID and stage

`findTaskLead(session, workspace, childThreadLinks, sessionsByKey)` returns the first of: the selected thread, then its parent, then that parent's parent (following `childThreadLinks` with `childWorkspaceId`/`childSessionId` -> `parentWorkspaceId`/`parentSessionId`, at most 8 steps, stopping on a repeat) whose title gives a `stage` from `splitStageTitle`. The Stage row shows that stage word (the same word as the sidebar badge, for example "Build", "Merged"). The Task row shows the lead's `backlogTask`, or, when the lead has none or no lead is found, the selected thread's own `backlogTask` (a worker is named `Implementer: TASK-77: ...`). A row with no value is left out. The card shows plain text, not a link to the backlog: the topbar already has the task chip for that.

### 3. Empty and not-applicable data

- A plain thread: sections WORK and PULL REQUESTS are not rendered at all.
- A row whose value is missing is left out: Branch on a detached HEAD or a folder that is not a git repository, Worktree for a Local thread, Task and Stage when no title carries them.
- Cost shows "Unknown" while `sessionUsageBySession` has no entry for the thread (no reply yet in this app run).
- Pull requests: `undefined` -> "Unknown" (`data-state="unknown"`); `[]` -> "No pull request" (`data-state="none"`); otherwise the list (`data-state="listed"`). "Unknown" uses the muted text color and "No pull request" the normal text color, so the two differ in wording and in look.

### 4. Diff base for "files changed"

The count compares the task's base branch with the worktree's HEAD, using the Changes tool's existing Branch scope: `createGitReview(path, { kind: "branch", baseRef })` in `apps/desktop/electron/platform/files/git-review.ts`, which diffs `merge-base(baseRef, HEAD)` against `HEAD`. This is what the task's pull request will contain. Uncommitted changes are not counted. The lifecycle rules make workers commit and push after every scenario, so committed work is the task's real progress, and the Changes tool's Uncommitted scope still shows the rest.

The base is the lifecycle's own rule, so it matches the branch pull requests target:

1. `base` from `<worktree>/openspec/lifecycle.json`, else the branch of the primary checkout: `readBase(root, primaryBranch)` from `plugins/lifecycle/src/state.ts`. Main already imports it (`electron/workflows/app-store-workflows.ts`).
2. The primary checkout is `dirname(git rev-parse --path-format=absolute --git-common-dir)`, run in the worktree. Its branch is `git -C <primary> rev-parse --abbrev-ref HEAD`.
3. `origin/<base>` when `git rev-parse --verify --quiet refs/remotes/origin/<base>` succeeds, else `<base>`. The lifecycle's own PR gate diffs against `origin/<base>` too; the local base branch in the primary checkout is often stale.

Alternative rejected: the Changes tool's default Branch base (`defaultBase` in `git-review.ts`: the remote's `HEAD`, else the upstream). Spike 2 shows it gives 1305 files for this very worktree, because `origin/HEAD` is `origin/main` while tasks here target `jk`. In a repository with no remote it gives no base at all (spike 1).

Alternative rejected: diff `merge-base` against the working tree. It would count uncommitted work, but then the card and the Changes tool's Branch scope would disagree, and "Open Changes" would show other numbers than the card.

### 5. The request to main

New request, next to the review requests:

- `contracts/review.ts`: `TaskChangesInput { readonly target: SessionRef }`, `decodeTaskChangesInput`, and `TaskChangesResult = { state: "available"; baseRef: string; files: number; added: number; removed: number } | ReviewIssue`.
- `contracts/ipc.ts`: channel `getTaskChanges: "pi-gui:get-task-changes"` and `getTaskChanges(input: TaskChangesInput): Promise<TaskChangesResult>` on `PiDesktopApi`. `electron/preload.ts` exposes it.
- `electron/workbench/task-base.ts`: `export async function taskBaseRef(checkoutPath: string): Promise<string | undefined>` (Decision 4, steps 1 to 3, `execFile` git, no shell).
- `electron/workbench/review-owner.ts`: `getTaskChanges(input)`. It checks `validateTask(input.target)`, gets the path with the existing `checkoutPath(input.target, input.target.workspaceId)`, calls `taskBaseRef`, returns `unavailable("missing-base", "No base branch for this task.")` without a base, else calls `createGitReview(path, { kind: "branch", baseRef })` and sums `lines` over its files with `null` as 0, as `lineTotals` in `diff-panel.tsx` does. It does not call `remember`, so it adds nothing to the review cache.
- `electron/ipc/review-requests.ts`: registers the handler with the decoder.

The renderer calls it each time the card opens on a task thread. While it waits the row shows "Counting...". On an issue the row shows "Unavailable" and "Open Changes" is not shown.

### 6. "Open Changes"

The button calls `workbench.setChanges({ workspaceId: selectedWorkspace.id, selectedPath: null, scope: { kind: "branch", baseRef } })` and then `workbench.openTool({ kind: "changes" })`, the same pair `handleViewFileInDiff` in `App.tsx` uses, then closes the card. Both sides then run `createGitReview` with the same scope, so the panel's `review-line-totals` equal the card's numbers.

### 7. Button, card and layout

- Button: an `icon-button topbar__icon` with a new `TaskSummaryIcon` (a rounded card outline with three short lines) in `src/ui/icons.tsx`, `aria-label="Task summary"`, `aria-haspopup="dialog"`, `aria-expanded`, `data-testid="topbar-task-summary"`, and the same shortcut-style tooltip wrapper as the side-panel toggle, reading "Task summary". It shows only in the threads view with a selected thread.
- Placement: in `App.tsx`, as the first child of `<Topbar>`, so it sits at the left of the actions cluster, before the backlog task chip and the thread actions. It stays visible when the side panel is open (the side-panel toggle hides then).
- Card: `role="dialog"`, `aria-label="Task summary"`, `data-testid="task-summary"`, absolutely positioned under the button and right-aligned to it, width 300px, max height `calc(100vh - 80px)` with scrolling. Styles in a new `src/styles/task-summary.css`, using only existing tokens: the context meter card's look (`--surface` background, `--radius-2xl`, `--elevation-popover`, `--text-strong` text, 12px font), `--muted` for headings and "Unknown", and `--diff-added-ink` / `--diff-removed-ink` for `+X` / `-Y` like the Review panel. So both appearances and every preset work. Section headings are small uppercase muted labels. Each section has `data-section="environment" | "chat" | "work" | "pull-requests"`; each row has `data-row="environment" | "repository" | "branch" | "worktree" | "cost" | "turns" | "task" | "stage" | "files"`.
- Pull requests: one `<button>` per item, text `<repository> #<number>`, and a state label with `data-pr-state`. A click calls `api.openExternal(url)`.
- Closing: Escape and outside-pointer listeners in the capture phase, the same pattern as `ReviewMenu` (`src/features/workbench/review-menu.tsx`). Escape returns focus to the button. The open flag is keyed by `selectedSessionKey`, so a thread switch closes the card.
- Code: `src/features/task-summary/task-summary.tsx` (button and card), `src/features/task-summary/task-summary-model.ts` (pure derivation of the rows from state: task thread rule, lead lookup, turns, cost text, pull request text). The model is pure so the component stays small.

### 8. Tests and screenshots

- `apps/desktop/tests/core/task-summary.spec.ts`, run by a new script `"test:core:task-summary": "pnpm build && node scripts/run-core-spec.mjs apps/desktop/tests/core/task-summary.spec.ts"` in `apps/desktop/package.json`. `run-core-spec.mjs` passes `--grep` through without a shell.
- Rig: `startStopWorkRig` from `tests/helpers/stop-work-rig.ts` (scripted model, real built-in lifecycle). Fake `gh` as in `tests/core/task-pull-requests.spec.ts`: a script in a temp `bin` put first on `PATH` with `PI_APP_TEST_EXACT_PATH=1`. The unknown/none test matches the branch in `"$*"` (`*"--head pi/unknown-pr-task-"*`), because the app names a worktree folder and its branch `pi/<slug of the prompt>-<suffix>` (`buildWorktreeOptions` in `electron/workspace/app-store-worktree.ts`); it appends `"$*"` to a log file so the test can wait until both lookups ran.
- Projects: `makeGitWorkspace` (branch `main`); for task tests also commit `openspec/config.yaml` = `schema: spec-driven`, as `tests/core/task-kind-chip.spec.ts` does. Worktree threads are started through the New thread surface (`openNewThread`, "Worktree", prompt, "Start thread"), so the workspace really has `kind: "worktree"`. A worktree opened directly as a workspace would be `kind: "primary"`, because the app only claims worktrees under its own worktree root.
- Task state: after the first reply the test overwrites `<worktree>/.pi/task/state.json` with the JSON in the scenario and sends a second message. The lifecycle's `nameLead` then renames the lead `[Build] TASK-77: Ship it` at the start of that run. The test waits for that title in `window.piApp.getState()`.
- Worker: `createChild` and `childOf` from `stop-work-rig.ts`; the lifecycle names it `Implementer: TASK-77: Ship it`.
- Cost: `emitTestSessionEvent` with a `sessionUpdated` snapshot whose `usage` has `totals.cost: 1.5` and `subscription: false`, then again with `subscription: true`, as `tests/core/context-meter-plan-limits.spec.ts` does. Emit after the second reply has finished, so no real usage report follows.
- External URL: stub `shell.openExternal` in main and read the calls, as `tests/core/external-links.spec.ts` does.
- Appearance: Settings -> Appearance -> radio "Light" / "Dark" -> "Back to app", as `applyTheme` in `tests/core/sidebar-stage-badge.spec.ts` does. Wait until `document.documentElement.classList.contains("dark")` matches before the screenshot.
- Screenshots: `window.screenshot({ path, animations: "disabled" })` of the whole window with the card open, into `<repository root>/.artifacts/task-summary/`, resolved from the spec file (`fileURLToPath(new URL("../../../../.artifacts/task-summary/", import.meta.url))`), not from the working directory. `.artifacts/` is already ignored by git. Each test removes its own files first, and after writing reads each file back and checks the 8-byte PNG signature and a size above 1000 bytes, so a missing or empty file fails the test. Files: `plain-thread-light.png`, `plain-thread-dark.png`, `task-thread-light.png`, `task-thread-dark.png`, `pull-requests-none.png`, `pull-requests-unknown.png`.
- `apps/desktop/tests/unit/task-base.spec.ts`: temp repositories made with `git init -b main` and `git worktree add`; the remote branch is made with `git update-ref refs/remotes/origin/jk HEAD`; the detached case with `git -C <primary> checkout --detach`.

### 9. Branch of a primary workspace

Found during build: `buildWorkspaceRecords` (`apps/desktop/electron/application/app-store-utils.ts`) set `branchName` only on worktree records. `worktreesByWorkspace` holds linked worktrees only. So the renderer had no branch for a Local thread, and scenario 1 (Branch "main") could not pass.

Fix: a helper `primaryBranchName(workspace, worktrees)` returns `{ branchName }` from the catalog entry with `kind === "primary"` and the same `workspaceId`, or `{}` on a detached HEAD. `buildWorkspaceRecords` spreads it into a primary record. This fills the existing optional field `WorkspaceRecord.branchName`. It is rebuilt on every state build from the worktree catalog and is not part of the saved UI state (`ui-state.json` stores no workspace records).

Side effect, accepted: three existing views already read `branchName` for a primary workspace and now show it. These are the topbar title tooltip (project name, then the branch), the topbar label in the threads view when no thread is selected, and the checkout label in the Review options menu. These code paths were written for it; they were empty only because the field was never set.

Alternative rejected: return the branch from `getTaskChanges`. That request runs only for task threads, and a Local thread is never one.

### 10. Open folder handler moves into useOpenInEditor

Found during build: `App.tsx` has an ESLint `max-lines` limit of 1440 (`eslint.config.mjs`), and the `TaskSummary` element pushed it over. To make room, the "Open folder" callback moves from `App.tsx` into `useOpenInEditor` (`src/features/threads/hooks/use-open-in-editor.ts`). The hook already has `api` and `workspaceId`, and now returns `openFolder`. `OpenInEditorButton` calls `state.openFolder()` instead of an `onOpenFolder` prop. It still calls `api.openWorkspaceInFinder(workspaceId)` and logs a failure the same way. Behaviour does not change.

## Spikes

1. Scratch repository (`git init -b main`, worktree on `pi/ship-it`): one commit adds `a.txt` (3 lines) and changes the one line of `README.md`; then an untracked file and a tracked edit are left uncommitted. `git diff --numstat $(git merge-base main HEAD) HEAD` prints `1 1 README.md` and `3 0 a.txt`: 2 files, +4 -1, and nothing uncommitted. This is the same `numstat` call the Branch scope makes (`git-review.ts`, `numstat(checkoutPath, [baseOid, headOid])`). In that repository `git for-each-ref refs/remotes` has no remote `HEAD`, so the Changes default base would be missing. `git rev-parse --path-format=absolute --git-common-dir` in the worktree gives the primary `.git`; the primary branch reads `main`. `git update-ref refs/remotes/origin/jk HEAD~1` makes `refs/remotes/origin/jk` resolvable.
2. This worktree (fast-forwarded to `origin/jk`, `openspec/lifecycle.json` = `{"base":"jk"}`): diff against `merge-base(origin/main, HEAD)` lists 1305 files; against `merge-base(origin/jk, HEAD)` it lists 0. The Changes default base is `origin/main` here (`refs/remotes/origin/HEAD -> origin/main`).
3. Code reading:
   - `buildWorkspaceRecords` sets `kind: "worktree"` only when an app-managed worktree record owns the path. `WorktreeManager.ownLinkedWorktrees` claims only paths under the app worktree root (`isAppWorktreePath`). So tests must start worktree threads through New thread.
   - `buildWorktreeOptions` names the folder `<slug(prompt) clamped to 18>-<suffix>` and the branch `pi/<folder>`.
   - The lifecycle writes `{ stage: "discuss" }` on a task worktree's first message and renames the lead with `nameLead` before every run once the state has `taskName`.
   - `api.openExternal` reaches `shell.openExternal` in main.
   - `DiffPanel` starts its base field from `selection.scope.baseRef`.
   - `SessionRecord.pullRequests` is set by `buildSessionRecord` for every thread of a tracked folder.

## Risks / Trade-offs

- [The card opens on a task with many changed files, and `createGitReview` lists blobs for up to its file cap] -> It runs only when the card opens, off the renderer thread, and is the same work the Changes tool does on open.
- [A lead in discuss has no stage in its title] -> The card still shows WORK (files) and PULL REQUESTS; only the Task and Stage rows are left out until the lead is named.
- [The lead's title is edited by the user] -> Task and Stage follow the title, like the sidebar badge does.
- [`origin/<base>` is stale because nobody fetched] -> The count is against the last fetched base. The lifecycle merges the base in before a pull request, which fetches it.

## Open Questions

None. "Running locally or remote": the app has no remote environment, so the card shows "Local" or "Worktree". This was flagged to the user and kept as designed. A later remote or cloud mode would add a third value to the same row.

## Review fix round 1

Review of draft PR #70 at `ce2074ae` (`.pi/task/review-log.md`, section "Review of PR #70"; evidence in `/tmp/pi-pr70-review.1Mf6KD`). There were 13 BLOCKING findings. 12 are accepted and 1 is refuted in part. No scenario text changes. Every fix makes the code do what the requirements already say, or makes a test check what its scenario already says.

### R1.1 Bounded, contained read of `openspec/lifecycle.json`, and task-only requests (finding 1, accepted)

`taskBaseRef` reads the repository's `openspec/lifecycle.json` through `readBase`, which calls `readFileSync` in Electron main. A repository can commit `openspec/lifecycle.json` as a symlink to `/dev/zero`. Then one click on the card blocks main and allocates memory until the read fails. `getTaskChanges` also runs for any catalogued thread, because `checkoutPath` checks only that the session exists, not that it is a task.

Fix:

- `plugins/lifecycle/src/state.ts`: split the pure part of `readBase` into `export function baseFromLifecycle(raw: string | undefined, primaryBranch: string): string | undefined`. It parses `raw` as JSON, returns the trimmed `base` string when set, and otherwise the same primary-branch fallback as today. `readBase` becomes `baseFromLifecycle(<file text or undefined>, primaryBranch)`. The lifecycle's behaviour does not change.
- `apps/desktop/electron/workbench/task-base.ts`: new `async function readLifecycleJson(checkoutPath: string): Promise<string | undefined>`. It returns `undefined` unless all of these hold:
  1. `lstat(join(checkoutPath, "openspec"))` is a directory (not a symlink).
  2. `open(join(checkoutPath, "openspec", "lifecycle.json"), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)` succeeds.
  3. `fstat` of that handle is a regular file of at most 4096 bytes.

  It then reads at most 4096 bytes and always closes the handle. All of this uses `node:fs/promises`. `taskBaseRef` calls `baseFromLifecycle(await readLifecycleJson(checkoutPath), primaryBranch)` and no longer imports `readBase`.

- `apps/desktop/electron/workbench/review-owner.ts`: add the option `readonly isTaskCheckout?: (checkoutId: string) => boolean` to `ReviewOwnerOptions`. `getTaskChanges` first returns `unavailable("not-a-task", "This thread is not part of a task.")` unless `this.options.isTaskCheckout?.(input.target.workspaceId)` is true. Only then does it call `checkoutPath` and `taskBaseRef`.
- `apps/desktop/electron/main.ts`: pass `isTaskCheckout: (checkoutId) => store.snapshot().workspaces.some((workspace) => workspace.id === checkoutId && workspace.kind === "worktree" && workspace.usesOpenSpec)`. This is the same rule the card uses (Decision 1).

Tests:

- `apps/desktop/tests/unit/task-base.spec.ts`, new test "a lifecycle file that is not a small regular file is ignored". In a linked worktree of a repository on `main`, the test makes `openspec/lifecycle.json` a symlink to `/dev/zero`, then a symlink to a file holding `{"base":"jk"}`, then a regular file of 5000 bytes that starts with `{"base":"jk"}` and is padded with spaces. It also makes `openspec` itself a symlink to a folder holding a valid `lifecycle.json` with `{"base":"jk"}`. Every case returns `main`, and the whole test finishes within its default timeout. Before the fix, the `/dev/zero` case blocks for seconds and the symlink cases return `jk`.
- `apps/desktop/tests/unit/review-owner.spec.ts`, new test "task changes are refused for a checkout that is not a task". It builds a `ReviewOwner` whose `isTaskCheckout` returns false, on a linked worktree with one commit ahead of `main`. `getTaskChanges` returns `state: "unavailable"` with code `not-a-task`. With `isTaskCheckout` returning true, the same call returns `state: "available"` with `files: 1`. Before the fix the first call returns `available`.

### R1.2 Primary branch from Git's worktree list (finding 2, accepted)

`dirname(--git-common-dir)` is not the primary checkout when the repository uses `git init --separate-git-dir`. The reviewer reproduced it: the result is no base instead of `main`. Spike: in such a repository, `git worktree list --porcelain` run in the linked worktree prints the main worktree first, with `branch refs/heads/main`. On a detached primary checkout, that block has a `detached` line and no `branch` line.

Fix in `task-base.ts`: new `async function primaryBranch(checkoutPath: string): Promise<string>`. It runs `git worktree list --porcelain` in `checkoutPath` and takes the first block (up to the first empty line). It returns the name after `branch refs/heads/` in that block, or `""` when the block has no `branch` line or git fails. `taskBaseRef` uses it and drops the `--git-common-dir` call and the `dirname` import.

Test: `task-base.spec.ts`, new test "the primary branch is found when the git folder is separate". The primary repository is created with `git init -b main --separate-git-dir <tmp>/meta/db <tmp>/primary`, given one commit, and given a linked worktree. `taskBaseRef(<worktree>)` returns `main`. Before the fix it returns `undefined`.

### R1.3 Pin the base to the exact branch ref (finding 3, accepted)

`taskBaseRef` checks `refs/remotes/origin/<base>` but returns the short name `origin/<base>`. Git resolves a short name to a tag before a remote branch. The reviewer reproduced it: with a tag `origin/jk` at the worktree's HEAD, the card counted 0 files instead of 1. Spike: with that tag present, `git rev-parse --symbolic-full-name origin/jk` exits non-zero ("refname 'origin/jk' is ambiguous"). Without the tag it prints the full ref.

Fix in `task-base.ts`. After choosing the base, set the pair:

- `short = "origin/<base>"` and `full = "refs/remotes/origin/<base>"` when the remote branch exists;
- otherwise `short = "<base>"` and `full = "refs/heads/<base>"`.

Then return `short` when `git rev-parse --symbolic-full-name <short>` exits 0 and prints exactly `full`. Otherwise return `full` when `git rev-parse --verify --quiet <full>` succeeds, and otherwise return `short`. The card shows the returned ref, and "Open Changes" passes the same ref to the Changes tool, so both compare the same commits. In every case without a clashing name, the result is unchanged (scenario 6 still shows `main`; scenario 7's results are unchanged).

Test: `task-base.spec.ts`, new test "a tag with the same name does not replace the remote branch". The test commits `{"base":"jk"}` as `openspec/lifecycle.json` in the worktree, sets `refs/remotes/origin/jk` to the primary's commit, makes a commit in the worktree, and runs `git tag origin/jk` there. `taskBaseRef` returns `refs/remotes/origin/jk`. Before the fix it returns `origin/jk`.

### R1.4 A capped count says so (finding 4, accepted)

`createGitReview` lists at most 2000 files and reports `coverage.state === "partial"` above that. `getTaskChanges` dropped the coverage, so the reviewer's 2001-file branch showed "2000 files" as the total. `numstat` has the same 2000 cap (`git-review.ts`), so exact totals would need a second, uncapped listing. Instead, the card says the count is a lower bound, the same way the Changes tool does.

Fix:

- `apps/desktop/contracts/review.ts`: the available `TaskChangesResult` gains `readonly complete: boolean`.
- `review-owner.ts` `getTaskChanges`: return `complete: snapshot.coverage.state === "complete"`.
- `apps/desktop/src/features/task-summary/task-summary-model.ts`: new pure `export function taskFilesLabel(files: number, complete: boolean): string`. It returns `"1 file"`, `"<n> files"`, or, when not complete, `"More than <n> files"`.
- `task-summary.tsx`: the files row uses `taskFilesLabel`. When not complete, it adds the muted text `in the first <n>` after the `-Y` span and before `vs <base>`.

Tests:

- `review-owner.spec.ts`, new test "task changes above the file cap are marked incomplete". A worktree gets one commit that adds 2001 one-line files. `getTaskChanges` returns `files: 2000` and `complete: false`. A worktree with one changed file returns `complete: true`. Before the fix the field does not exist.
- New file `apps/desktop/tests/unit/task-summary-model.spec.ts`, test "the files label says when the count is a lower bound". `taskFilesLabel(1, true)`, `(2, true)` and `(2000, false)` give `"1 file"`, `"2 files"` and `"More than 2000 files"`.

### R1.5 Branch of a Local folder opened inside a checkout (finding 5, accepted)

When the user opens a sub-folder of a git checkout as a project, `listGitWorktrees` (`apps/desktop/electron/platform/worktrees/worktree-manager.ts`) adds a synthetic `kind: "primary"` entry for that folder without `branchName`. The checkout root's entry, which has the branch, is `linked` from that folder's point of view and is dropped later by `ownLinkedWorktrees`. The reviewer reproduced a missing Branch row on `main`.

Fix in `listGitWorktrees`: when it adds the synthetic primary entry, first find the discovered entry whose `path` is the longest one with `workspacePath.startsWith(entry.path + sep)` (import `sep` from `node:path`). Copy its `branchName` and `headSha`, when set, into the synthetic entry. `primaryBranchName` in `app-store-utils.ts` then finds it as it does for a root folder. This fills the existing optional `branchName` field of a worktree catalog entry, which the app already keeps.

Test: `apps/desktop/tests/core/task-summary.spec.ts`, new test "a Local thread in a sub-folder of a checkout shows its branch". It runs `makeGitWorkspace`, creates the sub-folder `packages`, starts the rig on that sub-folder, starts a Local thread and opens the card. The Environment row reads "Local" and the Branch row reads "main". Before the fix the Branch row is missing.

### R1.6 The open state is reset on thread change (finding 6, accepted)

`TaskSummaryCard` keeps `openKey`, and `open` is `openKey === sessionKey`. A keyboard selection of another thread hides the card, but `openKey` keeps the old key, so going back reopens it. The reviewer reproduced this.

Fix in `task-summary.tsx`: replace `openKey` with `const [open, setOpen] = useState(false)` and `const [openFor, setOpenFor] = useState(sessionKey)`. During render, `if (openFor !== sessionKey) { setOpenFor(sessionKey); setOpen(false); }`. This is the reset-in-render pattern `useNow` in `context-meter.tsx` uses. Every `setOpenKey(null)` becomes `setOpen(false)`, and the button toggles with `setOpen((value) => !value)`.

Test: the worker test (R1.10) selects the worker and then the lead again by keyboard, and checks `aria-expanded="false"` and no card after each selection. Before the fix the second check fails.

### R1.7 The card is drawn above the panes, inside the window (finding 7, accepted)

The card is `position: absolute; right: 0` inside `.main`, which has `overflow: hidden`. With the side panel open at 1000x700, its left part is cut off (reviewer screenshot `surface-results/.../clipping.png`: the labels are cut).

Fix, following `apps/desktop/src/features/project-runs/run-menu.tsx`:

- Render the card with `createPortal(card, document.body)`. Add a `cardRef`.
- In a `useLayoutEffect` that runs while open, and again on a `resize` event of `window`, read the button's `getBoundingClientRect()`. Set the style `{ top: rect.bottom + 8, left: Math.max(8, Math.min(rect.right - 300, window.innerWidth - 308)), maxHeight: window.innerHeight - (rect.bottom + 8) - 8 }`.
- The outside-pointer listener ignores targets inside `rootRef` or `cardRef`.
- `task-summary.css`: `.task-summary__card` becomes `position: fixed; z-index: 90;` (the run menu's value). It drops `top`, `right`, `margin-top` and `max-height`, and keeps `width: 300px` and `overflow-y: auto`.

Test: `task-summary.spec.ts`, new test "the card stays inside the window with the side panel open". The test starts a Local thread, sets the window content size to 1000x700 with `BrowserWindow.getAllWindows()[0].setContentSize(1000, 700)`, and waits until `window.innerWidth` is 1000. It opens the side panel with `toggle-side-panel` and opens the card. The card's bounding box must have `left >= 0` and `right <= window.innerWidth`. `document.elementFromPoint(left + 4, top + 20)` must be inside the card. Before the fix `left` is 150 and `.main` starts at 220, so the point lands outside the card.

### R1.8 The turns test tells user messages from replies, and usage follows the end of the run (finding 8, accepted)

The fixture has two user messages and two replies, so a count of replies also gives "2". Usage is injected after a DOM count of replies, not after the run ended.

Fix in the test "cost, subscription and turns":

- The rig's `reply` holds the answer to the message "Second" on a promise that the test resolves.
- After sending "Second", the test waits for that user message in the transcript and opens the card. The Turns row must read "2" while only one reply exists. Then it closes the card and resolves the held reply.
- Before emitting usage, the test polls `getDesktopState` until the session's `status` is `"idle"` and the timeline has two replies.
- The rest of the test is unchanged. Before the fix to the test, a product that counted replies would pass.

### R1.9 The lead test reads the worktree record (finding 9, accepted)

The scenario says the branch and worktree name come from "the thread's worktree record". The test reads `WorkspaceRecord` instead.

Fix: find `record = state.worktreesByWorkspace[workspace.rootWorkspaceId!].find((entry) => entry.linkedWorkspaceId === lead.workspaceId)`. Assert that `record.branchName` matches `/^pi\/ship-it-/` and that `record.name` is not empty. Then assert the Branch row equals `record.branchName` and the Worktree row equals `record.name`. The fixture cannot make the worktree name differ from the workspace name, because both are the display name made from the prompt (`buildWorktreeOptions`). This is accepted as is.

### R1.10 The worker test selects without a pointer (finding 10, accepted in part)

Accepted: the test clicks "Expand children of ..." while the card is open, so that pointer event closes the card, not the thread change.

Fix: the test clicks the expand button before it opens the card on the lead. Then it selects the worker by `focus()` on `.session-row[data-session-id="<worker>"] .session-row__select` and `keyboard.press("Enter")`. It waits for `selectedSessionId` to equal the worker, then checks that the card is closed. It opens the card and checks the task facts as before. It closes the card, opens it again, selects the lead the same way by keyboard, and checks that the card is closed (R1.6).

Refuted: "isolate the lead data from the worker's for the PR assertion". The `task-pull-requests` requirement "Every thread's state carries its folder's pull requests" says every thread of a tracked folder carries the same list, and this change's requirement says every thread of a task shows the same pull requests. Reading the worker's own list is therefore correct, not a bug a test should catch. The lead lookup itself is still proven: the worker's title (`Implementer: TASK-77: Ship it`) has no stage, so the "Build" row can only come from the lead.

### R1.11 The unknown/none test checks the exact lookups (finding 11, accepted in part)

Accepted: the wait matches only `--head pi/...` substrings, not the `pr list` calls the scenario names.

Fix:

- The wait regexes become `/pr list --head pi\/unknown-pr-task-\S+ --state all/` and `/pr list --head pi\/no-pr-task-\S+ --state all/`, checked separately on the log.
- Before opening the "No PR task" card, the test polls `getDesktopState` until that session's `pullRequests` equals `[]`.

Refuted: "the assertions can pass before a bad failure handler converts Unknown to None". Turning a failed lookup into unknown is the pull request owner's job. That code is from PR #62, which this PR does not change. It is covered by the `task-pull-requests` scenario "A task is unknown until its lookups succeed" (`pull-request-owner.spec.ts`). This test checks how the card draws `undefined` and `[]`, and the fake `gh` fails every lookup for that branch, so a correct owner never reports `[]` for it.

### R1.12 The Changes check looks at the files (finding 12, accepted)

Fix in the test "files changed match the changes tool":

- The card's files row must have the exact text `2 files +4 -1 vs main` (`toHaveText`, which normalizes whitespace).
- After "Open Changes", the side panel must have exactly two `[data-testid^="diff-panel-reviewed-"]` elements: `diff-panel-reviewed-a.txt` and `diff-panel-reviewed-README.md`. `diff-panel-reviewed-scratch.txt` must not exist.

### R1.13 The unit test commits the lifecycle file (finding 13, accepted)

Fix in "the base follows the lifecycle base and prefers the remote branch": write `openspec/lifecycle.json` in the linked worktree, then `git add` and `git commit` it there, before the `jk` and `origin/jk` assertions. Before the detached case, `git rm` it and commit.

### R1 Impact on the proposal

The Impact list gains:

- `plugins/lifecycle/src/state.ts` (pure helper split out, behaviour unchanged);
- `apps/desktop/electron/main.ts` (`isTaskCheckout`);
- `apps/desktop/electron/platform/worktrees/worktree-manager.ts` (R1.5);
- the tests `apps/desktop/tests/unit/review-owner.spec.ts` and `apps/desktop/tests/unit/task-summary-model.spec.ts`.

The proposal has been updated.

## Review fix round 2

Review of PR #70 at `abf3856d` (evidence in `/tmp/pi-pr70-fix1.WPcK1O`). There are 5 open BLOCKING findings, and all 5 are accepted. No scenario text changes. Where a fix replaces part of an earlier decision, this section says so, and this section wins.

### R2.1 Read `openspec/lifecycle.json` from Git, not from the file system (finding 1, accepted)

The R1.1 read guards against symlinks with `lstat` and `O_NOFOLLOW`. This is not enough. The parent folder is checked by a separate `lstat` before `open`, so it can change in between. On Windows, `O_NOFOLLOW` is 0, so a final symlink is followed.

Simpler fix, which closes both holes on every platform: read the file as Git has committed it at the worktree's `HEAD`. Git never follows a symlink inside a commit. A symlink is stored as its own entry with mode `120000`, and a path through a symlinked folder has no entry at all. No file system read is left.

Spike (git 2.x, scratch repository):

- a committed `openspec/lifecycle.json -> /dev/zero` lists as `120000 blob <oid>`;
- a committed regular file lists as `100644 blob <oid>`, and `git cat-file -s` and `git cat-file blob` return its size and text;
- with `openspec` committed as a symlink to a folder that holds `lifecycle.json`, `git ls-tree HEAD -- openspec/lifecycle.json` prints nothing;
- an uncommitted file also prints nothing.

Fix in `apps/desktop/electron/workbench/task-base.ts`. Replace `readLifecycleJson` with this:

1. Run `git ls-tree -z HEAD -- openspec/lifecycle.json` in the checkout. Match the output with `/^(100644|100755) blob ([0-9a-f]+)\t/`. On no match or a git failure, return `undefined`.
2. Run `git cat-file -s <oid>`. Return `undefined` unless the number is at most 4096.
3. Return the output of `git cat-file blob <oid>`.

Remove the `node:fs`, `node:fs/promises` and `constants` imports. `baseFromLifecycle` and the `isTaskCheckout` gate from R1.1 stay as they are.

Effect: an uncommitted change to `lifecycle.json` is ignored until it is committed. The lifecycle plugin reads the working file. The two differ only while such an edit is uncommitted. This matches scenario 7, which speaks of a committed file. Every task worktree has the committed file from its base, so the card and the lifecycle agree in normal use.

Test: rewrite the body of "a lifecycle file that is not a small regular file is ignored" in `apps/desktop/tests/unit/task-base.spec.ts`. Each case is committed in the linked worktree before the assertion, and removed with `git rm` and a commit after it:

- a symlink `openspec/lifecycle.json -> /dev/zero`;
- a symlink to a file outside the repository that holds `{"base":"jk"}`;
- a regular 5000-byte file that starts with `{"base":"jk"}`;
- `openspec` as a symlink to a folder outside the repository that holds `lifecycle.json` with `{"base":"jk"}`;
- last, a regular `openspec/lifecycle.json` with `{"base":"jk"}` that is written but not committed.

In every case `taskBaseRef` returns `main`. Before this fix, the last case returns `jk`, because the file system read takes the uncommitted file.

### R2.2 The lead test gives the workspace a different name (finding 2, accepted)

The reviewer showed that `window.piApp.renameWorkspace(workspaceId, name)` changes `WorkspaceRecord.name` and leaves `WorktreeRecord.name` alone. My round 1 reason for keeping identical names was wrong.

Fix in "a task lead shows its task, stage and pull requests" (`apps/desktop/tests/core/task-summary.spec.ts`):

- After `startTaskRig`, call `window.evaluate((id) => window.piApp.renameWorkspace(id, "A different checkout label"), lead.workspaceId)` as fixture setup. This is the API the workspace menu's Rename uses.
- Poll `getDesktopState` until the lead's `WorkspaceRecord.name` is `"A different checkout label"`.
- Then assert the linked `WorktreeRecord.name` is not that label, and that the card's Worktree row equals `record.name` (R1.9) and is not `"A different checkout label"`.

A renderer that showed the workspace name would now fail.

### R2.3 Only an exact branch is a base (finding 3, accepted)

`git rev-parse --verify <full>` resolves revision expressions, so a base `jk^{commit}` passes. When no branch exists, the short name is returned and then resolves to a tag. The reviewer reproduced both cases: `available, 0 files` for a tag-only `jk`, and acceptance of `jk^{commit}`. Spike: `git show-ref --verify --quiet <ref>` exits 0 only for an existing ref with exactly that name. It rejects `refs/remotes/origin/jk^{commit}` and `refs/heads/main~0`, and it rejects `refs/heads/jk2` when only the tag `jk2` exists.

Fix in `taskBaseRef`, after `base` is known:

1. If `git show-ref --verify --quiet refs/remotes/origin/<base>` exits 0: `short = "origin/<base>"`, `full = "refs/remotes/origin/<base>"`.
2. Otherwise, if `git show-ref --verify --quiet refs/heads/<base>` exits 0: `short = "<base>"`, `full = "refs/heads/<base>"`.
3. Otherwise return `undefined`. The owner already turns that into `missing-base` "No base branch for this task", and the card shows "Unavailable" with no "Open Changes".
4. Return `short` when `git rev-parse --symbolic-full-name <short>` exits 0 and prints exactly `full`. Otherwise return `full`.

The old fall-through `return short` is gone. The `git` helper must report the exit status for `show-ref`; it returns `undefined` on a non-zero exit, and `show-ref --quiet` prints nothing on success. So use a separate `async function refExists(cwd: string, ref: string): Promise<boolean>`, which is true when the command resolves without an error.

Tests in `task-base.spec.ts`:

- New test "a base without an exact branch gives no base":
  - commit `{"base":"jk"}`, create only the tag `jk` in the worktree, and expect `undefined`;
  - then set `refs/remotes/origin/jk`, commit `{"base":"jk^{commit}"}`, and expect `undefined`.

  Before the fix these return `jk` and `jk^{commit}`.

- "the base follows the lifecycle base and prefers the remote branch": before the `jk` assertion, run `git branch jk` in the primary checkout. The scenario's WHEN ("a committed `openspec/lifecycle.json` of `{"base":"jk"}` and no `refs/remotes/origin/jk`") does not say whether a local `jk` branch exists, so its text stays. The result `jk` now needs that branch. The other assertions are unchanged.

### R2.4 and R2.5 The card stays in the topbar's DOM, positioned against the topbar (findings 4 and 5, accepted)

The R1.7 portal causes both new findings:

- the fixed position is computed only on window resize, so the card stays put when the side panel opens by keyboard (reproduced: the button moved 400 px left and the card did not);
- the card sits at the end of `body`, so Tab from the button skips it (reproduced: Tab focused `thread-header-menu`).

The clipping that R1.7 fixed came from the card being wider than the space between the button and the left edge of the conversation column. `.main` has `overflow: hidden`, and the topbar spans exactly the conversation column (`.main--with-side-panel > .topbar { grid-column: 1 }`).

Fix, with no portal and no measuring code: the card goes back inside `.task-summary`, right after the button, but is positioned against the topbar. CSS then keeps it inside the conversation column, following every layout change, and DOM order makes it the next Tab stop. This replaces R1.7.

- `apps/desktop/src/features/task-summary/task-summary.tsx`:
  - remove `createPortal`, `cardRef`, the `placement` state, the `useLayoutEffect` that places the card, the `resize` listener, and `CARD_WIDTH`;
  - render the card as the last child of the `.task-summary` root;
  - the outside-pointer check goes back to `rootRef.current?.contains(target)` only.
- `apps/desktop/src/styles/task-summary.css`:
  - `.task-summary` drops `position: relative`;
  - `.task-summary__card` becomes `position: absolute; top: calc(100% + 8px); right: 8px; width: min(300px, calc(100% - 16px)); max-height: calc(100vh - 80px); z-index: 40; -webkit-app-region: no-drag;` and keeps `overflow-y: auto` and its look.
- `apps/desktop/src/styles/topbar.css`: `.topbar` gains `position: relative`. This is safe. The only absolute children of the topbar are the shortcut tooltips, inside `.shortcut-tooltip-wrap { position: relative }`, and `.open-in-editor__menu`, inside the relative `.open-in-editor`. The sidebar toggle and the header action errors are outside the topbar.
- `apps/desktop/src/app/App.tsx`: move `<TaskSummary ... />` from the first to the last child of `<Topbar>`, after the `ChatHeaderActions` block. This replaces the placement in Decision 7. The button is then left of the open-in-editor control and the side-panel toggle, so it sits well within 300 px of the topbar's right edge, and the right-aligned card stays under it.

Tests in `task-summary.spec.ts`:

- Rename "the card stays inside the window with the side panel open" to "the card stays under its button inside the conversation column" and change its steps:
  1. Set the content size to 1000x700 and open the card with the side panel closed.
  2. Press the side-panel shortcut: `Meta+Alt+b` on macOS, `Control+Alt+b` elsewhere (`contracts/ipc.ts`, `toggleSidePanel`). Wait for `.main--with-side-panel`.
  3. Read the boxes of the card, the button and `[data-testid="topbar"]`.
  4. Assert: `card.left >= topbar.left`, `card.right <= topbar.right`, `card.top >= topbar.bottom`, and the button's horizontal center between `card.left` and `card.right`. `document.elementFromPoint(card.left + 4, card.top + 20)` must be inside the card.

  Before the fix, the card keeps its old position over the side panel and the first right-edge assertion fails.

- In "files changed match the changes tool", before the existing mouse steps:
  1. Focus the button and press Enter.
  2. Wait for "Open Changes" and press Tab. "Open Changes" must be focused.
  3. Press Escape. The card must be closed and the button focused.

  Before the fix, Tab focuses the thread actions menu.
