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
- [ ] R1.3 (finding 5, rule 2: a failed retirement save still deletes the checkout, and a restart then loses the read-only state) In `apps/desktop/electron/platform/worktrees/worktree-tracking.ts`, `retire`:
  - Do not save outside the queue. The queued job first runs `await this.save()`. If that save throws, it logs the warning, restores the record without `retiredAt` in `this.worktrees`, calls `this.onChange()` and returns without calling `this.remove`.
  - After a successful removal, keep `markRemoved` and then `await this.save().catch(logWarning)`. If only this second save fails, a restart still sees `retiredAt`, so the thread stays read-only. Only the removed count is lost, and the gap between the totals shows it, which the design accepts for failures.
  - Add the unit test "a retirement that cannot be saved removes nothing" in a new file `apps/desktop/tests/unit/worktree-tracking.spec.ts`. Make a temp folder, create a regular file `blocker` in it, and build a `WorktreeTracker` with the file path `<tmp>/blocker/tracked-worktrees.json`, so every save fails with ENOTDIR. Pass a `remove` stub that records its calls. Call `record(...)`, then `retire(owner)`, then wait for the queue. Expect the stub to have no call and `retiredWorktrees()` to be empty. It fails before the fix because the stub is called.

Refuted:

- Finding 1 (replacement worktree or reused branch name): no reachable trigger. pi-gui makes each path as `<root>/<repo>/<slug>-<6 random hex>` (`buildWorktreeOptions`) and never reuses one. `git worktree add` refuses an existing non-empty folder. A replacement needs someone to `git worktree move` the task checkout out of pi-gui's private folder by hand and then add a different worktree at that exact random path. Reusing the branch name needs the exact `pi/<slug>-<hex>` name recreated for other work. An agent that renames or switches the branch inside the task checkout does no harm: the folder is the owner's (archive approves removing it), and `branch -D` then finds no branch of that name or deletes the recorded one.
- Finding 4 (git errors read as "branch gone"; stat errors read as "folder gone"): not material, and the trigger is practically unreachable. It needs the user to move the project folder in the seconds between `worktree remove` and `branch -D` of a background removal. The only effect is one stale local branch ref (no data loss, no disk use) and a removed total one too high. A stat permission error on the worktree folder needs its parent, pi-gui's own `<root>/<repo>` folder, made non-searchable. The rule 4 failure test makes a subfolder read-only, which leaves the root stat-able.
- Finding 5, creation-path part (`record` ignores a failed save): not material. Each save writes the whole in-memory list, so the next successful save of any record or retirement persists it. If no save succeeds before a restart, the worktree is merely untracked, which is exactly the state before this change. Nothing is deleted. Failing thread creation instead would need deleting the just-created session, which repository rules forbid.
