## 0. No worktree without a thread

- [x] 0.1 Write the test "the folder menu offers no Create permanent worktree" in `apps/desktop/tests/core/worktree-cleanup.spec.ts`; see it fail.
- [x] 0.2 Add the helper `createWorktreeThread` to `apps/desktop/tests/helpers/electron-app.ts`, delete `createPermanentWorktreeFromSidebar`, and move every call site listed in design Decision 2 to it. Delete the tests "creates and selects a worktree-backed workspace from the desktop UI" (`worktrees.spec.ts`) and "a failure main reports shows under the folder row" (`responsive-actions.spec.ts`). In "project actions show progress on the folder row", drop the held create step and make the worktree with the helper, as the modified `action-feedback` scenario says.
- [x] 0.3 Delete the create-without-a-thread code path listed in design Decision 2.
- [x] 0.4 Run 0.1 and the Verified by commands of the modified `action-feedback` and `worktree-removal` scenarios, plus `pnpm --filter @pi-gui/desktop run test:core:worktrees`; fix what fails; commit and push.

## 1. Tracking store and totals

- [x] 1.1 Write `apps/desktop/tests/core/worktree-cleanup.spec.ts` with the test "a new worktree thread raises the created total and the totals survive a restart"; see it fail.
- [x] 1.2 Add `apps/desktop/electron/platform/worktrees/worktree-tracking.ts` (design Decision 1) and load it at startup in `app-store.ts`.
- [x] 1.3a Write the test "a thread forked into a worktree owns its worktree" in `worktree-cleanup.spec.ts`; it passes only after section 2 too.
- [x] 1.3 Record the worktree after its owner session exists in `createThreadSession` and `forkThread` (Decision 3).
- [x] 1.4 Add `worktreeTotals` to `DesktopAppState` and the "Worktrees" group to Settings > General with translated labels (Decision 9).
- [x] 1.5 Run 1.1 until it passes; commit and push.

## 2. Removal on owner archive

- [x] 2.1 Write the tests "archiving the owner removes its folder and local branch even with unsaved work", "archiving a worker alone keeps the worktree", "a worktree made before tracking is neither removed nor counted" and "a removal that fails does not raise the removed total" in `worktree-cleanup.spec.ts`; see them fail.
- [x] 2.2 Add `GitWorktreeManager.forceRemoveAppWorktree` (Decision 6).
- [x] 2.3 Add `retireOwnedWorktree` to `WorkspaceOwnerHost`, call it in `archiveThreads` and `archiveIdleSession`, and run removals on one queue in the tracker (Decisions 5 and 6).
- [x] 2.4 Run the four tests until they pass; commit and push after each one that passes.

## 3. Epic leads

- [x] 3.1 Write the tests "archiving the workflow thread removes each lead's worktree" and "a finished lead archived by the workflow loses its worktree" in `apps/desktop/tests/core/epic-workflow.spec.ts`; see the first fail.
- [x] 3.2 Archive a workflow thread's leads and their descendants in `archiveSession` (Decision 7).
- [x] 3.3 Run both tests until they pass; commit and push.

## 4. Read-only threads of removed worktrees

- [x] 4.1 Write the test "a thread whose worktree was removed opens read-only without Restore, also after a restart" in `worktree-cleanup.spec.ts`; see it fail.
- [x] 4.2 Set `WorkspaceRecord.worktreeRemoved` from retired records; skip `driver.openSession` for such sessions; skip the startup warning for their paths (Decision 8).
- [x] 4.3 Show the read-only composer surface with the removed-worktree notice, and hide Restore on the archived row and in the thread menu (Decision 8).
- [x] 4.4 Run the test until it passes; commit and push.

## 5. Wrap-up

- [x] 5.1 Run every scenario's Verified by command and the repository baseline checks (`docs/ci-baseline.md`); fix what fails.
- [x] 5.2 Review the diff for unused code and duplicate paths; commit and push.

## Review fix round 1

- [x] R1.1 (finding 2, rule 2: a reachable race deletes the checkout of a restored thread) Make Restore impossible for every thread of a retired worktree, in the sidebar model and in main.
  - `apps/desktop/contracts/thread-groups.ts`, `collectThreadEntries`: the non-primary folder entries and the `linkedWorkspaces` entries add `...(ws.worktreeRemoved ? { worktreeRemoved: true as const } : {})`, where `ws` is the folder for the first and `workspace` for the second. The fallback entries keep theirs.
  - `apps/desktop/electron/workspace/app-store-workspace.ts`: add `isInRemovedWorktree(sessionRef: SessionRef): boolean` to `WorkspaceOwnerHost`. Bind it in `app-store.ts` to the existing private `inRemovedWorktree`.
  - In `unarchiveSession`, before `store.driver.unarchiveSession`, if `store.isInRemovedWorktree(sessionRef)`, throw `new Error("This thread's worktree was removed, so the thread cannot be restored.")`. `withErrorHandling` turns it into `lastError`.
  - Add the unit test "a thread of a removed worktree is flagged in every entry kind" to `apps/desktop/tests/unit/thread-groups.spec.ts`. It builds a state with two workspaces with `worktreeRemoved: true`. The first is also listed as a linked worktree in `worktreesByWorkspace` of its root. The second has no root workspace in the state, so it lists as its own folder. `buildThreadSidebarModel` must give `worktreeRemoved: true` on the archived entries of both. It fails before the fix because only fallback entries carry the flag.
  - Add the test "main refuses to restore a thread of a removed worktree" to `apps/desktop/tests/core/worktree-cleanup.spec.ts`. Start a Worktree thread, archive it, and wait until its folder is gone. Call `window.piApp.unarchiveSession({ workspaceId, sessionId })`. Expect the session to keep `archivedAt`, and `lastError` to contain "cannot be restored". It fails before the fix because main unarchives it.
- [x] R1.2 (finding 3, rule 2: archiving a workflow while a lead is being created leaves that lead running with its worktree) In `apps/desktop/electron/workflows/app-store-workflows.ts`, `startLeads`, right after `const lead = await host.startLead(...)` and before `starting.set`:
  - If `host.isArchived(workflowRef)`, run `await host.archiveLead(lead.ref)`, then `await patch(id, node.taskId, { status: "waiting" })`, then `return`. `archiveLead` archives the idle new lead through `archiveIdleSession`, which retires and removes its worktree. No brief is delivered.
  - After `starting.set` the lead is visible in the workflow views, so the cascade in `archiveSession` already finds it. No other change is needed.
  - Add the unit test "a lead created while its workflow is archived is archived at once and gets no brief" to `apps/desktop/tests/unit/workflow-archive.spec.ts`, using that file's rig. The `startLead` stub marks the workflow session archived and then resolves with a new idle lead ref. Expect `archiveLead` to have been called with that ref, `deliver` to have no call, and the node status to be "waiting". It fails before the fix because the brief is delivered and the lead stays open.
- [x] R1.3 (finding 5, rule 2: a failed retirement save still deletes the checkout, and a restart then loses the read-only state) In `apps/desktop/electron/platform/worktrees/worktree-tracking.ts`, `retire`:
  - Do not save outside the queue. The queued job first runs `await this.save()`. If that save throws, it logs the warning, restores the record without `retiredAt` in `this.worktrees`, calls `this.onChange()` and returns without calling `this.remove`.
  - After a successful removal, keep `markRemoved` and then `await this.save().catch(logWarning)`. If only this second save fails, a restart still sees `retiredAt`, so the thread stays read-only. Only the removed count is lost, and the gap between the totals shows it, which the design accepts for failures.
  - Add the unit test "a retirement that cannot be saved removes nothing" in a new file `apps/desktop/tests/unit/worktree-tracking.spec.ts`. Make a temp folder, create a regular file `blocker` in it, and build a `WorktreeTracker` with the file path `<tmp>/blocker/tracked-worktrees.json`, so every save fails with ENOTDIR. Pass a `remove` stub that records its calls. Call `record(...)`, then `retire(owner)`, then wait for the queue. Expect the stub to have no call and `retiredWorktrees()` to be empty. It fails before the fix because the stub is called.

Refuted:

- Finding 1 (replacement worktree or reused branch name): no reachable trigger. pi-gui makes each path as `<root>/<repo>/<slug>-<6 random hex>` (`buildWorktreeOptions`) and never reuses one. `git worktree add` refuses an existing non-empty folder. A replacement needs someone to `git worktree move` the task checkout out of pi-gui's private folder by hand and then add a different worktree at that exact random path. Reusing the branch name needs the exact `pi/<slug>-<hex>` name recreated for other work. An agent that renames or switches the branch inside the task checkout does no harm: the folder is the owner's (archive approves removing it), and `branch -D` then finds no branch of that name or deletes the recorded one.
- Finding 4 (git errors read as "branch gone"; stat errors read as "folder gone"): not material, and the trigger is practically unreachable. It needs the user to move the project folder in the seconds between `worktree remove` and `branch -D` of a background removal. The only effect is one stale local branch ref (no data loss, no disk use) and a removed total one too high. A stat permission error on the worktree folder needs its parent, pi-gui's own `<root>/<repo>` folder, made non-searchable. The rule 4 failure test makes a subfolder read-only, which leaves the root stat-able.
- Finding 5, creation-path part (`record` ignores a failed save): not material. Each save writes the whole in-memory list, so the next successful save of any record or retirement persists it. If no save succeeds before a restart, the worktree is merely untracked, which is exactly the state before this change. Nothing is deleted. Failing thread creation instead would need deleting the just-created session, which repository rules forbid.

## Review fix round 2

- [x] R2.1 (finding 2, rule 2: after a successful removal and removal of the project, Restore shows again on a primary-classified row) In `apps/desktop/contracts/thread-groups.ts`, `collectThreadEntries`, the primary folder's own entries (`...folder.sessions.map(...)`, the "Local" entries) also add `...(folder.worktreeRemoved ? { worktreeRemoved: true as const } : {})`. Now every entry copies the flag of the workspace record it is built from, however `app-store-utils.ts` classifies that workspace.
  - Add the unit test "a removed worktree listed as a primary folder still has no Restore" to `apps/desktop/tests/unit/thread-groups.spec.ts`. It builds a state with one workspace that has `kind: "primary"`, no `rootWorkspaceId`, `worktreeRemoved: true` and one archived session, which is what main builds once the project is gone. `buildThreadSidebarModel` must give that archived entry `worktreeRemoved: true`. It fails before the fix because primary entries never copy the flag.
- [x] R2.2 (finding 3, rule 2: a lead start that resolves while the workflow archive is in progress gets its brief and escapes the frozen cascade) Mark the target as archiving before the cascade takes its snapshot, and let the workflow loop count that mark as archived.
  - `apps/desktop/electron/application/app-store.ts`: add `private readonly archivingThreads = new Set<string>()`. Add the host methods `beginArchiving(ref: SessionRef): void` (add `sessionKey(ref)`) and `endArchiving(ref: SessionRef): void` (delete it) to `WorkspaceOwnerHost` and bind them. The workflow host's `isArchived` becomes `!session || Boolean(session.archivedAt) || this.archivingThreads.has(sessionKey(ref))`.
  - `apps/desktop/electron/workspace/app-store-workspace.ts`, `archiveSession`: inside the `withErrorHandling` callback, the first statement is `store.beginArchiving(target)`, then `try { ...the existing body...; return await store.refreshState(...) } finally { store.endArchiving(target) }`. Nothing may be awaited between `beginArchiving` and `const before = store.workspaceState()`. Use `return await` so the mark lasts until the archive and the refresh are done.
  - Why this is race-free: `publishWorkflows` sets `state.workflows` synchronously, in the same turn as `starting.set` and the post-start `isArchived` check in `startLeads`. A start that resolves before `beginArchiving` is therefore already in `before.workflows` and the cascade archives it. A start that resolves after `beginArchiving` sees `isArchived` true and archives its new lead itself (R1.2 code). The pre-start check also sees the mark, so no new start begins during the archive.
  - Add the unit test "a lead whose start resolves while the workflow archive is in progress is archived and gets no brief" to `apps/desktop/tests/unit/workflow-archive.spec.ts`. Combine that file's two rigs: a real `createWorkspaceOwner` over the stub store (first test) and a workflow host with `makeRepo` (R1.2 test). The stub store implements `beginArchiving`, `endArchiving` and `isArchived` as above. One node already has an open lead with an open worker. The worker's `stopThreadRunIfBusy` waits on gate 1. A second node is waiting with no dependencies, and its `startLead` stub waits on gate 2, then adds an open session `new-lead` to the stub store and returns it.
    - Order: start `owner.tick()` and let it reach `startLead`. Start `workspace.archiveSession(workflowRef)` and let it reach gate 1. Release gate 2 and await the tick. Release gate 1 and await the archive.
    - Expect `deliver` to have no call for `new-lead`, and `new-lead` to be archived.
    - It fails before the fix because the post-start check sees the workflow still open, delivers the brief, and the cascade's snapshot never had the new lead.
- [x] R2.3 (finding 4, user decision: count a removal only when git confirms the branch ref is missing and the folder is confirmed gone) In `apps/desktop/electron/platform/worktrees/worktree-manager.ts`:
  - Replace `pathExists` with an exported `confirmPathMissing(path: string): Promise<boolean>`. It returns `false` when `stat` succeeds, `true` when `stat` fails with `code === "ENOENT"`, and rethrows any other error.
  - Add an exported `confirmBranchMissing(repoRoot: string, branchName: string): Promise<boolean>`. It runs `git -C <repoRoot> rev-parse --verify --quiet refs/heads/<branchName>`. It returns `false` on exit 0 and `true` on exit code 1, and rethrows any other failure: exit 128 when the repository is gone, or a spawn error. Spike, 2026-12-18: a missing ref exits 1, a missing repository folder exits 128, and `stat` under a `chmod 000` folder fails with EACCES.
  - In `forceRemoveAppWorktree`, use `!(await confirmPathMissing(targetPath))` in place of `await pathExists(targetPath)` in both places. Replace the final `branchLeft` block with `if (!(await confirmBranchMissing(repoRoot, input.branchName))) throw new Error(...)`. Any thrown error reaches the tracker's existing catch, so the removal is not counted. Keep `branch -D ... .catch(() => undefined)`, since the confirm step decides. No merged, pushed or dirty check is added.
  - Add the unit test "removal is confirmed only by a missing ref and a missing folder" to `apps/desktop/tests/unit/worktree-manager.spec.ts`. In a temp git repo:
    - `confirmBranchMissing` returns `false` for an existing branch and `true` for an absent one, and rejects for a deleted repository folder.
    - `confirmPathMissing` returns `false` for an existing folder and `true` for an absent path, and rejects for a path inside a `chmod 000` folder. The test restores the mode in `finally`.
    - The rejecting cases fail before the fix, because today every error reads as "gone".

The contract does not change: every scenario's text and Verified by command stay the same.

## Review fix round 3

- [x] R3.1 (finding 4, user decision: count a removal only when git confirms the branch ref is missing) In `apps/desktop/electron/platform/worktrees/worktree-manager.ts`, `confirmBranchMissing`, return `true` only when the failure has `code === 1` and its `stderr` is empty after `trim()`. Read it as `String((error as { stderr?: unknown }).stderr ?? "")`. Every other failure rethrows, so the removal is not counted.
  - Why not `git show-ref --exists`: it needs git 2.43 or newer. pi-gui runs the user's system git, and the git that ships with Xcode on macOS can be older than that. Here, 2.54 is installed, and CI uses the git of the GitHub ubuntu, macos and windows images. `rev-parse --verify --quiet` works on every git version.
  - Spike (2026-12-18, git 2.54) of `rev-parse --verify --quiet refs/heads/<b>`:

    | Ref                             | Exit | stderr                              |
    | ------------------------------- | ---- | ----------------------------------- |
    | missing                         | 1    | empty                               |
    | malformed loose ref (`garbage`) | 1    | `warning: ignoring broken ref`      |
    | dangling symref                 | 1    | `warning: ignoring dangling symref` |
    | malformed `packed-refs` line    | 128  | (fatal)                             |
    | loose ref to an unknown object  | 0    | empty (read as present)             |

    So only a truly missing ref passes. A stray unrelated warning on stderr makes a real removal count as not removed. That is the conservative side, and it shows in the gap.

  - Add the unit test "a broken or dangling branch ref is not read as missing" to `apps/desktop/tests/unit/worktree-manager.spec.ts`. In a temp git repo:
    - write `garbage\n` to `.git/refs/heads/pi/bad`, and expect `confirmBranchMissing(repo, "pi/bad")` to reject;
    - write `ref: refs/heads/nowhere\n` to `.git/refs/heads/pi/sym`, and expect `confirmBranchMissing(repo, "pi/sym")` to reject;
    - expect `confirmBranchMissing(repo, "pi/none")` to resolve `true`.
      It fails before the fix, because exit 1 alone reads as missing.
- [x] R3.2 (new finding, rule 2: `archiveFinishedLeads` saves `leadArchived: true` for a lead whose archive is still in progress; if that archive fails, the lead is never retried and keeps its worktree) Split "archived" from "archiving" on the workflow host.
  - `apps/desktop/electron/workflows/app-store-workflows.ts`: add `isArchiving(ref: SessionRef): boolean` to the host interface, next to `isArchived`.
  - `apps/desktop/electron/application/app-store.ts`: `isArchived` goes back to `!session || Boolean(session.archivedAt)`. The new `isArchiving` is `this.archivingThreads.has(sessionKey(ref))`.
  - In `startLeads`, the three workflow checks become `host.isArchived(workflowRef) || host.isArchiving(workflowRef)`: the `nextStarts` hold argument, the pre-start check and the post-start check. This keeps the R2.2 guarantee.
  - In `archiveFinishedLeads`, add `if (host.isArchiving(lead)) continue;` before the `host.isArchived(lead)` line. A lead being archived is skipped this tick and looked at again on the next tick, once its archive has either landed (`archivedAt` set) or failed (still open, so `archiveLead` runs). `leadArchived` is saved only after a confirmed archive.
  - Add `isArchiving: () => false` to the other host stubs in `apps/desktop/tests/unit/` that build a workflow host (`workflow-plan`, `workflow-questions`, `thread-pause`, `runtime-bridges` and any others that type-check against the host).
  - Add the unit test "a finished lead whose archive is in progress is not marked archived" to `apps/desktop/tests/unit/workflow-archive.spec.ts`, using the first test's rig. A merged node's lead is done and idle, and the host's `isArchiving` returns `true` for it while `isArchived` returns `false`. After `owner.tick()`, expect `leadArchived` to be unset and `archiveLead` to have no call. Then set `isArchiving` to `false` (the archive failed, so the lead is still open). After another `tick()`, expect `archiveLead` to have been called once and `leadArchived` to be `true`. It fails before the fix: with the broadened `isArchived`, the first tick saves `leadArchived: true`, and the second tick never calls `archiveLead`.
  - The R2.2 test "a lead whose start resolves while the workflow archive is in progress is archived and gets no brief" must still pass. Its stub store now implements `isArchiving` from the archiving set and `isArchived` from `archivedAt` only.

The contract does not change: every scenario's text and Verified by command stay the same.
