# Design

## Context

See proposal.md for why. Almost every fact the card shows is already in the window's state. Only the changed-files count needs main.

| Fact | Where the renderer finds it today |
| --- | --- |
| Local or Worktree | `WorkspaceRecord.kind` of the selected workspace (`"primary"` or `"worktree"`). The new-thread picker uses the same words. |
| Repository | `rootWorkspace.name` (already the topbar's first label). |
| Branch | `selectedWorktree?.branchName ?? selectedWorkspace.branchName` (`App.tsx` already derives `selectedWorktree`). A primary workspace record had no `branchName` before this change; see Decision 9. |
| Worktree name | `selectedWorktree?.name ?? selectedWorkspace.name`, for `kind === "worktree"` only. Same rule as `checkoutLabel` in `topbar.tsx`. |
| Cost | `snapshot.sessionUsageBySession["<workspaceId>:<sessionId>"]`, fields `totals.cost` and `subscription`. The context meter reads the same entry. |
| Turns | The selected thread's transcript (`activeTranscript` in `App.tsx`): items with `kind === "message"` and `role === "user"`. |
| Task ID, stage | `splitStageTitle(title)` from `apps/desktop/src/features/threads/stage-title.ts`, on the lead's title. Parents come from `snapshot.childThreadLinks`. |
| Pull requests | `SessionRecord.pullRequests` (see `openspec/specs/task-pull-requests/spec.md` and Decision 9 of the archived `track-task-pull-requests` design). |
| Task thread | `selectedWorkspace.kind === "worktree" && selectedWorkspace.usesOpenSpec`. `usesOpenSpec` is computed from the folder itself (`app-store-utils.ts:155`). |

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
