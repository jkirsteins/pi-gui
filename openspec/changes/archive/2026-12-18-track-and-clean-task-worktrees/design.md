## Context

pi-gui makes a git worktree for each task thread under `<userData>/worktrees/<repo>/<folder>` on a `pi/<folder>` branch (`buildWorktreeOptions` in `apps/desktop/electron/workspace/app-store-worktree.ts`). Nothing removes it when the thread is archived. The startup prune (`pruneOrphanedWorktrees` in `apps/desktop/electron/platform/worktrees/worktree-manager.ts`) skips every path in the catalog, so it never collects task worktrees. On 2026-12-18 this filled the disk with 273 worktrees.

What the code does today (checked by reading it and by the spikes below):

- Worktrees are made in three places, all in `app-store-worktree.ts`: `createThreadSession` (new thread in the Worktree environment, `start_thread`, epic leads through `startWorktreeThread`), `forkThread` (fork into a worktree) and `createWorktree`. `createWorktree` has one caller: the folder menu item "Create permanent worktree" (`sidebar.tsx` -> `use-workspace-menu.tsx` -> `api.createWorktree`). Its `fromSessionId` branch ("Create worktree from a thread") has no caller in the renderer. Nothing else in main, the remote API or the plugins calls it.
- In `createThreadSession` and `forkThread` the worktree is made first and the session right after, in the new worktree workspace. So the owner is known at creation: it is that session.
- `create_child_thread` creates the child in the parent's workspace (`app-store-orchestration.ts`, `driver.createSession(workspace, ..., { parent })`). Workers therefore share their lead's worktree and are never the session created with it.
- `start_thread` and epic leads go through `startWorktreeThread` -> `createThreadSession`, so they are owners of their worktrees.
- The worktree catalog (`WorktreeCatalogEntry`) is rebuilt from `git worktree list` on each refresh (`refreshWorktreesNow` -> `replaceWorkspaceWorktrees`). A field added there would be lost. So the records need their own store.
- Archive paths: `archiveSession` (sidebar Archive, "Done and archive", the menu; it archives `childThreadLinks` descendants first, then the target) and `archiveIdleSession` (agent `archive_child_threads`, and `archiveFinishedLead` used by the workflow loop after `archiveDescendants`). Both end in `archiveThreads` or `driver.archiveSessionIfIdle`.
- Epic subtask leads are NOT in `childThreadLinks`. They are linked only through `state.workflows[].nodes[].lead`. So archiving a workflow thread today does not archive its leads. Only merged or completed leads are archived, by `archiveFinishedLeads` in `app-store-workflows.ts`.
- A worker thread already shows a read-only composer surface (`composer__read-only`, `data-testid="composer-read-only"` in `apps/desktop/src/features/conversation/composer-panel.tsx`).

## Goals / Non-Goals

**Goals:** the user's confirmed understanding and decisions 1 to 8 in the brief of 2026-12-18 (TASK-29).

**Non-Goals:**

- Worktrees made before this change. They are not recorded, not removed and not counted. About 142 are on disk now.
- Retrying a failed removal later, or showing failures. The user reads the gap between the totals.
- Changing the startup prune, deleting remote branches, deleting session files.
- Rust build output per worktree (TASK-443).

## Decisions

### 1. A separate tracking store

New module `apps/desktop/electron/platform/worktrees/worktree-tracking.ts`. It owns the file `<userData>/tracked-worktrees.json`, read with `readJsonWithBackup` and written with `writeFileAtomicQueued` (`apps/desktop/electron/persistence/atomic-file-write.ts`), as `workflow-store.ts` does.

```ts
export interface TrackedWorktree {
  readonly path: string; // canonical worktree folder
  readonly branchName: string; // pi/<folder>
  readonly projectPath: string; // the project checkout it was made from
  readonly owner: { readonly workspaceId: string; readonly sessionId: string };
  readonly createdAt: string;
  readonly retiredAt?: string; // the owner was archived; removal started
  readonly removedAt?: string; // folder and local branch are gone
}
export interface TrackedWorktreesFile {
  readonly version: 1;
  readonly totals: { readonly created: number; readonly removed: number };
  readonly worktrees: readonly TrackedWorktree[];
}
```

The totals are stored counters, not counts of the list, so the list never needs pruning to keep them right. A missing file means `{ created: 0, removed: 0 }` and no records.

Rejected: an `ownerSessionId` field on `WorktreeCatalogEntry`. The catalog is rebuilt from git on every refresh and drops it.

### 2. No worktree without a thread

The user chose to remove the ability to create a worktree without a thread (2026-12-18: "Remove that ability to create worktrees and simplify the codebase"). Delete, with no flag and no shim:

- `createWorktree` in `apps/desktop/electron/workspace/app-store-worktree.ts`, and its entries in `WorkspaceOwner` and `createWorkspaceOwner` (`app-store-workspace.ts`) and `AppStore.createWorktree` (`app-store.ts`).
- `desktopIpc.createWorktree` and the `createWorktree` API method in `apps/desktop/contracts/ipc.ts`; `CreateWorktreeInput` in `apps/desktop/contracts/desktop-state.ts`; the handler and the `"createWorktree"` member in `register-desktop-ipc.ts`; `expectCreateWorktreeInput` in `request-validation.ts`; the method in `preload.ts`.
- `createWorktree` in `use-workspace-menu.tsx` (with its "Creating worktree" action label) and the "Create permanent worktree" menu item in `sidebar.tsx`.
- `buildWorktreeOptions` keeps its `fromSessionWorkspaceId` and `fromSessionId` parameters, because `forkThread` still passes the source thread to name the worktree. `sessionTitleForWorktree` stays for the same reason.

Kept: `GitWorktreeManager.createWorktree` (used by every thread path) and the "Remove worktree" action (`removeWorktree`). Remove worktree stays reachable: the folder row of an orphan worktree offers it. It is the only way to remove a worktree made before this change by hand, and those are untracked. A tracked worktree removed by hand is not counted as removed; the user can see that as a gap.

Tests that used the removed action to set up a worktree switch to a new helper `createWorktreeThread(window, root)` in `apps/desktop/tests/helpers/electron-app.ts`. It calls `window.piApp.startThread({ rootWorkspaceId: root.id, environment: "worktree" })` with no prompt, waits until a new workspace with `kind === "worktree"` and `rootWorkspaceId === root.id` exists, and returns it. It replaces `createPermanentWorktreeFromSidebar` and the direct `piApp.createWorktree` calls. Call sites: `worktrees.spec.ts` (all tests but the first, which is deleted), `responsive-actions.spec.ts` ("project actions show progress on the folder row"; "a failure main reports shows under the folder row" is deleted), `workspace-icon.spec.ts`, `sidebar-model-mark.spec.ts`, `backlog-viewer.spec.ts`, `same-project-thread-messages.spec.ts`, `start-thread-tool.spec.ts` and `review-scopes.spec.ts`. With no prompt, no model request is sent.

### 3. Recording at creation

After the owner session exists, the store calls `tracker.record(...)`:

- `createThreadSession`: after `driver.createSession` succeeds, when `input.environment === "worktree"`.
- `forkThread`: after `driver.forkSession` succeeds, when `input.environment === "worktree"`.

Recording after the session exists means a rolled-back creation is never counted. `record` raises `totals.created` by one in the same write.

### 4. Who is the owner

The owner is the session created with the worktree. Rule: a recorded worktree is removed only when its `owner` ref is archived. Archiving any other thread (a worker, a helper, a second thread the user started in the worktree folder) does nothing to the worktree. No other rule is needed: workers are created in the lead's workspace and are never the recorded owner.

### 5. One hook on every archive path

New host method `retireOwnedWorktree(ref: SessionRef): void` on `WorkspaceOwnerHost`. It is called once for each thread, right after that thread's archive write succeeds:

- in `archiveThreads`, after `store.driver.archiveSession(sessionRef)`;
- in `archiveIdleSession`, after `store.driver.archiveSessionIfIdle(sessionRef)`.

Every archive path runs through one of these two. If the ref owns a record that is not retired, the tracker sets `retiredAt`, saves, and puts the removal on a queue. Otherwise it does nothing.

### 6. Removal runs in the background, one at a time

The archive call does not wait for the removal. Deleting a multi-GB `target/` folder can take many seconds, and the archive must stay quick. A single promise chain in the tracker runs removals one after another, in archive order. The failure scenario relies on this order.

New method `GitWorktreeManager.forceRemoveAppWorktree({ projectPath, path, branchName })`:

1. `git -C <projectPath> worktree remove --force --force <path>`. Two `--force` flags also remove a locked worktree (spike 1).
2. If step 1 fails and the folder still exists, the removal failed: stop, do not delete the branch.
3. `git -C <projectPath> worktree prune`, then `git -C <projectPath> branch -D <branchName>`. Ignore a "branch not found" error.
4. Refresh the project's worktree rows (`refreshWorktrees`) so the sidebar drops the row.
5. Success means: the folder does not exist and `git rev-parse --verify --quiet refs/heads/<branchName>` fails.

It never pushes, never touches a remote ref and never touches session files. It refuses a `branchName` that does not start with `pi/` and a `path` outside the app worktree root, as `removeWorktree` already does.

On success the tracker sets `removedAt` and raises `totals.removed` by one. On failure it logs a warning and changes nothing else. The record stays retired.

Rejected: awaiting the removal inside the archive. It blocks the archive button for as long as the delete takes.

### 7. Archiving a workflow thread archives its leads

In `archiveSession`, the descendants of the target are the `childThreadLinks` descendants plus, when the target is a workflow thread, each node lead in `state.workflows` for that thread and those leads' own descendants. They are archived before the target, children first, as today. `WorkspaceStateView` gains `workflows`. This makes the cascade the user described true. The leads' runs stop, as archive already does for children.

### 8. Read-only threads of removed worktrees

`WorkspaceRecord` gains `worktreeRemoved?: true`. Main sets it on a worktree workspace whose path is the `path` of a retired record. It is set from the moment of retirement, not only after success, because a failed removal can leave a half-deleted folder that git no longer lists (spike 1).

- Main, `ensureSessionReady` and `ensureSessionSubscription` in `app-store.ts`: for a session in a `worktreeRemoved` workspace, load the transcript only and never call `driver.openSession`. Spike 2 showed that `openSession` fails with "Stored session working directory does not exist" and sets `lastError`, while the transcript still loads from the session file.
- Main, startup: skip `unavailableStartupWorkspace` for paths of retired records. Spike 2 showed one startup warning per missing worktree folder otherwise.
- Renderer, `composer-panel.tsx`: when the selected workspace has `worktreeRemoved`, show the existing `composer__read-only` surface with the notice "This thread's worktree was removed. The thread is read-only." and no "Chat with Lead" button.
- Renderer: no Restore button on the archived row (`ThreadSessionRow` `onAction`) and no "Restore thread" item in `buildThreadActions` (`thread-actions.tsx`) for a session in a `worktreeRemoved` workspace.

This is read-only, not only "no Unarchive". It is simple because the read-only surface already exists, and without the runtime guard every open of such a thread would show an error. No main-side refusal of unarchive is added: with Restore and the composer hidden, no user path can restore the thread, and agent messages never unarchive a thread (`thread-archive` spec).

### 9. Settings totals

`DesktopAppState` gains `worktreeTotals: { readonly created: number; readonly removed: number }`, read from the tracker. Settings > General gets a group "Worktrees" with two rows, "Worktrees created" and "Worktrees removed", each showing its number. Labels go through `t(...)` like the other rows. This is one small state field. No new IPC channel is needed and no Node access is given to the renderer.

## Spikes

1. **Forced git removal** (`/tmp/gitspike.*`, plain git, 2026-12-18). A worktree on `pi/task-1` with a pushed commit, an unpushed commit, a modified tracked file, an untracked file and an ignored `target/` folder: plain `git worktree remove` refused; `--force` removed the whole folder, including `target/`. `git branch -d` refused ("not fully merged"); `git branch -D` deleted it. `git ls-remote` still listed `refs/heads/pi/task-1` on the remote. A locked worktree needed `--force --force`. A worktree with a `chmod 555` subfolder holding a file made `git worktree remove --force --force` fail (exit 255, "Permission denied"). The folder stayed partly on disk, and `git worktree list` no longer listed it. This is how the failure test makes a removal fail.
2. **Archived thread with a deleted worktree folder** (Playwright against the built app of the primary checkout, spec in `/tmp/wt-spike`, 2026-12-18). Started a thread in the Worktree environment, archived it, ran `git worktree remove --force` on its folder, opened it from Archived. The transcript showed the first message, read from the session file under the agent folder, not the worktree. But `lastError` was "Stored session working directory does not exist: <path>", and the composer and its message box were visible. After a restart the workspace and its archived session were still listed, `startupDiagnostics` had an ENOENT entry for the folder, and opening the thread set the same `lastError`. Decision 8 removes both errors.
3. **Owner and cascade facts** (code reading, listed under Context): workers share the parent's workspace; epic leads are not `childThreadLinks` children; both archive paths end in `archiveThreads` or `archiveSessionIfIdle`.

## Risks / Trade-offs

- [The app quits while a removal runs] -> The record stays retired without `removedAt`. The folder may be half-deleted. The thread stays read-only, and the gap between the totals shows it. Retry is out of scope.
- [A removal fails] -> The thread is still read-only even if its folder is intact. Accepted: the folder may be broken, and the user did archive the owner.
- [A second thread the user started by hand in the worktree folder] -> It is not archived with the owner. After removal it becomes read-only through the workspace flag. Accepted.
- [Archiving a workflow thread now stops its running leads] -> This is the cascade the user asked for. Archive already stops children's runs.
- [Windows: a process holding the folder open blocks deletion] -> The removal fails and is not counted. Not tested; CI runs Linux and macOS.

## Review bar

The scenario checks prove, on the real Electron app with real git repositories:

- that the folder menu no longer offers Create permanent worktree and the preload API has no `createWorktree`;
- that a worktree made with a thread is recorded with its folder, branch, project, owner and creation time, is counted, and is owned by that thread, for a new Worktree thread and a fork into a worktree, the two code paths that create worktrees (`start_thread` and epic leads use the same `createThreadSession` path as a new Worktree thread; the epic scenarios can only remove a lead's worktree if it was recorded), and that the totals persist;
- that archiving the owner removes the folder and the local branch with unsaved work present, keeps the remote branch and the session file, and counts the removal;
- that archiving a worker alone, or a thread in a worktree made outside pi-gui, removes and counts nothing;
- that a failed removal is not counted;
- that archiving a workflow thread archives its leads and a lead's running worker, stops that worker, and removes the leads' worktrees, and that the workflow's automatic archive of a finished lead removes its worktree;
- that a thread of a removed worktree opens read-only with its transcript, without Restore, without an error, and without a startup warning.

They leave out, as accepted risks:

- `archive_child_threads` on a recorded owner: it shares the `archiveIdleSession` hook that the finished-lead scenario covers;
- a locked worktree (spike 1 only), quitting during a removal, Windows;
- the look of the Settings rows and the read-only notice beyond their text.

## Size

The change has 15 scenarios. Only 10 are new behaviour, all in `worktree-cleanup`. The other 5 are existing scenarios carried along by the removal of "Create permanent worktree":

- 3 `action-feedback` scenarios are copied unchanged into the renamed inline-error requirement. OpenSpec cannot drop one scenario from a modified requirement, so the requirement is removed and added again under a new name. Their tests do not change.
- 2 scenarios ("Project actions show progress on the folder row" and the orphan worktree removal) change only how their worktree is made.

Keep it as one change. The removal and the tracking belong together: once creation without a thread is gone, every worktree has an owner and is recorded. A split would ship a state where some worktrees are made without an owner and never cleaned up. The 10 new scenarios fit under the limit. Each of the two code paths that create a worktree (`createThreadSession` and `forkThread`) has its own scenario, because the user wants every worktree pi-gui creates recorded.
