## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, signatures, texts and file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. Shared rules (Decision 2)

- [x] 1.1 `git mv apps/desktop/electron/workspace/archive-family.ts apps/desktop/contracts/archive-family.ts`. Replace `RefreshStateOptions` with `ArchiveSelection`, move `WorkspaceStateView` (exported as `ArchiveFamilyState`) and `selectionAfterArchiving` into it, add the `archivePending` skip, and add `archiveFamilyOf` and `selectionAfterArchive`, all as in Decision 2.
- [x] 1.2 Make `archiveSession` in `apps/desktop/electron/workspace/app-store-workspace.ts` use `archiveFamilyOf` and `selectionAfterArchive` as in Decision 2. Update every importer named in Decision 2.
- [x] 1.3 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-family.spec.ts apps/desktop/tests/unit/archive-child-threads.spec.ts` and `pnpm typecheck`.

## 2. The mark and the sidebar model (Decision 1)

- [x] 2.1 Add `archivePending?: true` to `SessionRecord` in `apps/desktop/contracts/desktop-state.ts` with the doc line from Decision 1.
- [x] 2.2 In `buildThreadSidebarModel` (`apps/desktop/contracts/thread-groups.ts`), drop entries whose session has `archivePending`, in the filter that drops thread starts. Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts`.

## 3. UI archive and restore (Decisions 3 and 4)

- [x] 3.1 In `apps/desktop/tests/unit/state-patches.spec.ts`, write `the archive patch hides the archived threads and moves the selection like main` from the scenario "The window's archive change follows main's rules" in `specs/action-feedback/spec.md`. Build each fixture from `createEmptyDesktopAppState()` with one project "P". For (b) add a `childThreadLinks` entry from L to W. Call `archiveSessionPatch(state, target)(state)` and check the fields the scenario names. See it fail.
- [x] 3.2 Add `archiveSessionPatch` and `restoreSessionPatch` to `apps/desktop/src/app/actions/state-patches.ts` as in Decisions 3 and 4. Run the 3.1 command until it passes.
- [x] 3.3 Add the `snapshot` parameter to `useThreadActions` and pass `snapshot` from `apps/desktop/src/app/App.tsx`. Add the archive patch, the restore patch and the restore `release()` as in Decisions 3 and 4.
- [x] 3.4 In `apps/desktop/tests/core/responsive-actions.spec.ts`, make these test changes (Decision 8). Write each test from its scenario in `specs/action-feedback/spec.md`. For "no element has a status ... after 400 ms", wait 400 ms with `window.waitForTimeout(400)` and then expect `window.getByRole("status", { name: /^Archiving/ })` (or `/^Restoring/`) to have count 0. Check the active row with `window.locator(".session-row--active")` and the header with `window.locator(".chat-header__title")`. Read `archivedAt` from main with `getDesktopState`.
  - Replace "a slowed archive shows progress on the thread row" with "an archived thread leaves the sidebar at once".
  - Delete "archiving twice while pending calls main once".
  - Split "restore and mark as read show progress on the thread row" into "a restored thread is listed at once" and "mark as read shows progress on the thread row". Keep the mark-as-read steps as they are.
  - Add "a failed restore goes back to archived with the error". Use `hold(harness, desktopIpc.unarchiveSession, "forced restore failure")`, then `release(harness, desktopIpc.unarchiveSession)`. Locate the archived row with `window.locator(".session-list--archived .session-row", { hasText: "Restore me" })` and its alert with the file's `alertUnder`.
  - In "a pending action does not hide the error of another action on the same thread", hold `desktopIpc.renameSession` instead of `desktopIpc.archiveSession`. Rename "Busy thread" to "Busy renamed" from the row's menu ("Rename thread", fill the field, press Enter). Locate the row by its `data-session-id` from then on. Expect the status named `/^Renaming/` where the test expected `/^Archiving/`.
- [x] 3.5 In `apps/desktop/tests/core/visible-action-progress.spec.ts`, delete "a slowed archive shows its progress text on the thread row". Rewrite "two pending actions on a thread row at the narrowest sidebar show one progress text inside the row" from its scenario: hold `desktopIpc.setSessionPinned` and `desktopIpc.renameSession`, click the row's Pin button, then rename the thread from the row's menu, locate the row by its `data-session-id`, and expect the single label "Pinning...".
- [x] 3.6 Run the `Verified by` command of every scenario in `specs/action-feedback/spec.md`, and also `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts apps/desktop/tests/core/visible-action-progress.spec.ts apps/desktop/tests/core/thread-menu.spec.ts apps/desktop/tests/core/archive.spec.ts`.

## 4. Main's pending mark and the event (Decisions 5 and 6)

- [x] 4.1 In `apps/desktop/tests/unit/archive-task-request.spec.ts`, rename the test to `archive and pending requests act only for the thread that sent them` and extend it from its scenario in `specs/task-archive/spec.md`: give the fake bridge an `archiveTaskPending` that records its context, emit `pi-gui:archive-task-pending` the same three ways, and expect one record per event, each for the thread's own context. See it fail.
- [x] 4.2 Add the event, the bridge method and the listener (Decision 6) in `orchestration-runtime.ts`, `runtime-bridges.ts` and `main.ts`. Run the 4.1 command until it passes.
- [x] 4.3 Add the map, `markTaskArchivePending`, `withArchivePending`, the `noteTaskArchiveRequested` change, `noteArchivePendingStatus` and `clearArchivePending` in `apps/desktop/electron/application/app-store.ts`, and the `clearArchivePending` call in `archiveSession`, as in Decision 5. Run `pnpm typecheck`.

- [x] 4.4 In `markTaskArchivePending`, build the family as `[...descendantThreads(state.childThreadLinks ?? [], sessionRef), ...workflowTreeOf(state, sessionRef)]` (archived threads kept), not with `archiveFamilyOf`, as in Decision 5 "The stand-down on Done". Import both from `apps/desktop/contracts/archive-family.ts`.

## 5. The plugin (Decision 7)

- [x] 5.1 In `plugins/lifecycle/test/lifecycle-done-approval.test.ts`, add the test `archive options emit the pending event and keep-open options do not` from its scenario in `specs/task-stages/spec.md`. Use the file's `setUp` helper as the existing tests "a merged pull request without a recorded approval shows the Done card" (for (a) and (b)) and "a merge choice on the merge card approves Done only for its pull request" (for (c) and (d)) do. Filter `emitted` by the channel `pi-gui:archive-task-pending` and check the count, the data `{ sessionId: "s" }` and the recorded phase: call `setPhase("set_stage")` before each `set_stage` call and `setPhase("merge-card")` before answering the merge card. See it fail.
- [x] 5.2 Implement Decision 7 in `plugins/lifecycle/extensions/lifecycle.ts`. Run the `Verified by` command of `specs/task-stages/spec.md`, then `node --test "plugins/lifecycle/test/**/*.test.ts"`.

## 6. Done and archive in the real app (task-archive and sidebar-quick-answers)

- [x] 6.1 In `apps/desktop/tests/core/archive-finished-task.spec.ts`, change the rig's `reply` so the reply after the `set_stage` result awaits a promise that the test resolves (`return held.then(() => ({ text: "Task is done" }))`). Extend "done and archive archives the lead and its workers and shows New thread" from its scenario. Read `archivePending`, `archivedAt` and `status` from `getDesktopState`. While the reply is held, check the lead only: it is marked and not archived; do not check the worker, which the stand-down on Done archives. Check the lead's row with `window.locator(\`.session-row[data-session-id="${lead.sessionId}"]\`)`.
- [x] 6.2 In the same file, add "a stopped run after done and archive lists the task again" from its scenario. Stop the lead with `window.evaluate` calling `piApp.selectSession(lead)` and then `piApp.cancelCurrentRun()`. Poll until the lead's status is not "running" before the checks. Move the shared setup into one helper function in the file so both tests use it.
- [x] 6.3 In `apps/desktop/tests/core/sidebar-quick-answers.spec.ts`, rename "merge and archive from the sidebar shows progress until the row leaves the list" to "merge and archive from the sidebar removes the row at once" and rewrite it from its scenario: at each checkpoint expect `row` to have count 0, and drop the `expectHeldAnswer`, `recordRowStates` and `expectOneStep` checks. Read `archivePending` from `getDesktopState`. In "a failed archive after merge and archive shows the failure in the row", replace `await expectProgress(groupInRow, "Merging and archiving...")` with `await expect(row).toHaveCount(0)`.
- [x] 6.4 Run every `Verified by` command of `specs/task-archive/spec.md` and `specs/sidebar-quick-answers/spec.md`.

## 7. Finish

- [x] 7.1 Run `pnpm check`. Fix what it reports.
- [x] 7.2 Run every `Verified by` command in this change's specs once more, all in one go, and report each result.
- [x] 7.3 Review the diff for unused code (for example an unused export left in `app-store-workspace.ts`) and remove it.

## Review fix round 1

Findings 1 and 2 have one cause: `markTaskArchivePending` creates the pending entry inside a queued window action, while `noteTaskArchiveRequested` and the status hook change it outside the queue. Fix 1 records the entry the moment the event reaches main, before any await, and queues only the selection move. Then the order of the plugin's events alone decides the outcome, as it already does for `noteTaskArchiveRequested`. No scenario text or `Verified by` command changes: the contract is unchanged.

- [x] R1.1 (findings 1 and 2, rule 2: a reachable race in the pending mark) Move the mark's bookkeeping into a new file `apps/desktop/electron/application/archive-pending.ts`:

  ```ts
  /** In-memory marks for threads that wait for their lead's run to end before they are archived. */
  export class ArchivePendingMarks {
    private readonly entries = new Map<string, { threads: Set<string>; sawRunning: boolean; requested: boolean }>();
    /** Adds or widens the lead's mark. An existing mark keeps its `sawRunning` and `requested`. */
    announce(leadKey: string, threadKeys: readonly string[], running: boolean): void;
    noteRequested(leadKey: string): void;
    /** Running sets `sawRunning`. Any other status drops the mark when `sawRunning && !requested`. */
    noteStatus(leadKey: string, status: string): void;
    clear(leadKey: string): void;
    has(leadKey: string): boolean;
    isMarked(threadKey: string): boolean;
    get size(): number;
  }
  ```

  `announce` on an existing entry adds the new keys to `threads`, sets `sawRunning = sawRunning || running`, and leaves `requested` as it is. On a new entry it sets `requested: false`.
- [x] R1.2 In `apps/desktop/electron/application/app-store.ts`, replace the `archivePending` Map with `private readonly archivePending = new ArchivePendingMarks()`. Make `noteTaskArchiveRequested`, `noteArchivePendingStatus`, `clearArchivePending` and `withArchivePending` call `noteRequested`, `noteStatus`, `clear` and `isMarked`/`size`.
- [x] R1.3 In `app-store.ts`, split `markTaskArchivePending` in two:
  - `noteTaskArchivePending(sessionRef: SessionRef): void`, synchronous. It builds the family from `this.state` exactly as `markTaskArchivePending` does now (descendants and workflow tree, archived threads kept). It calls `this.archivePending.announce(sessionKey(sessionRef), [sessionRef, ...family].map(sessionKey), this.sessionFromState(sessionRef)?.status === "running")`.
  - `moveOffPendingArchive(sessionRef: SessionRef): Promise<DesktopAppState>`. It runs `await this.initialize()`. When `!this.archivePending.has(sessionKey(sessionRef))`, it returns `this.refreshState()`: the run already ended or the archive already ran, so the window stays where it is. Otherwise it builds the same family from `this.state` and returns the refresh of fix R1.5.
- [x] R1.4 In `apps/desktop/electron/main.ts` `archiveTaskPending`, call `store.noteTaskArchivePending(sessionRef)` right after `sessionRefFromExtensionContext(ctx)`, before any await, with the comment `// Before any await: main applies the run's end after this request.` The queued action calls `store.moveOffPendingArchive(sessionRef)`.
- [x] R1.5 (finding 3, rule 2: the window stays on a hidden lead) In `moveOffPendingArchive`, compute `selection = selectionAfterArchive(this.state, sessionRef, family)` and return `this.refreshState({ ...selection, clearLastError: true, ...(selection.selectedSessionId === "" ? { selectNoSession: true } : {}) })`. Without `selectNoSession`, `resolveSelectedSessionIdFromCatalog` (`workspace/startup-selection.ts`) falls back to the first unarchived thread of the workspace, which is the lead itself, because it is not archived yet.
- [x] R1.6 Regression tests. Write each one first and see it fail:
  - New `apps/desktop/tests/unit/archive-pending.spec.ts`, test `a second announcement keeps the archive request`: `announce("L", ["L"], true)`, `noteRequested("L")`, `announce("L", ["L"], true)`, `noteStatus("L", "idle")`, then expect `has("L")` to be true. It fails against the old rule, which set `requested: false` on every announcement. Port that rule into the class first to see the failure, then fix it.
  - Same file, test `a run that ends before the window moves leaves no mark`: `announce("L", ["L", "W"], true)`, `noteStatus("L", "idle")`, then expect `has("L")` and `isMarked("W")` to be false. The same file also covers the merge-card case, in test `a mark made while idle waits for the next run`: `announce("L", ["L"], false)`, `noteStatus("L", "idle")` and expect `has("L")` true; then `noteStatus("L", "running")`, `noteStatus("L", "idle")` and expect `has("L")` false. These tests pin the class rules. The order fix in R1.4 is checked by code review: it uses the same "before any await" pattern as `archiveTask`, which the core test "merge and archive from the sidebar removes the row at once" relies on.
  - In `apps/desktop/tests/core/sidebar-quick-answers.spec.ts`, test `merge and archive from the open lead moves the window off it`: `launchLead("monitor", { quickAnswers: false })`. Keep the lead open (do not call `openNewThread`). Answer the in-thread `card` with `answerCard(window, "Merge and archive", undefined, card)` from `../helpers/question-cards`. Then poll `getDesktopState`: the lead has `archivePending`, and `selectedSessionId` is `""` while the merge reply is still held. It fails before R1.5 because the refresh falls back to the lead, so `selectedSessionId` stays the lead's id.
- [x] R1.8 (added during implementation, confirmed by the designer) In `resolveViewSessionId` (`app-store.ts`), the last fallback also skips threads with `archivePending`. Without it the window view fell back to the still-unarchived lead and the R1.6 core test failed. This follows Decision 1: no list or fallback picks a thread waiting to be archived. No scenario changes. The core test does not check `activeView`: for a lead with no workers the single-thread rule keeps "threads" with no thread selected (Decision 5).
- [x] R1.7 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-pending.spec.ts apps/desktop/tests/unit/archive-task-request.spec.ts`, the new core test, every `Verified by` command of `specs/task-archive/spec.md` and `specs/sidebar-quick-answers/spec.md`, and `pnpm check`. Commit and push.

## Review fix round 2

Finding 3, kept open (rule 2: a reachable trigger). Checked in code. `standDownTask` ends with a plain `this.refreshState({ markSelectedSessionViewed: false })` (`app-store.ts`, end of `standDownTask`). With the store's selection empty after the move, `refreshState` calls `resolveSelectedSessionIdFromCatalog(selectedWorkspaceId, this.state.selectedSessionId, ...)`. That function falls back to the first unarchived thread of the workspace, which is the lead: it is marked but not archived yet. Any other plain refresh during the lead's last run does the same, so `selectNoSession` on the one move call cannot hold. The root fix: the catalog fallback skips marked threads, the same way it skips archived ones. No scenario text or `Verified by` command changes: the contract is unchanged.

- [x] R2.1 In `apps/desktop/electron/workspace/startup-selection.ts`, give `resolveSelectedSessionIdFromCatalog` a fourth parameter `isPendingArchive: (sessionId: string) => boolean = () => false`. The fallback becomes `workspaceSessions.find((session) => !session.archivedAt && !isPendingArchive(session.sessionRef.sessionId))`. The preferred-thread branch does not change, so a thread the window asks for by id is still kept. Update the doc comment to "Otherwise the first thread in the workspace that is not archived and not waiting to be archived, or \"\"."
- [x] R2.2 In `app-store.ts` `refreshState` (the `resolveSelectedSessionIdFromCatalog` call), pass `(sessionId) => this.archivePending.isMarked(sessionKey({ workspaceId: selectedWorkspaceId, sessionId }))`.
- [x] R2.3 In `moveOffPendingArchive`, remove the `selectNoSession` spread added in R1.5. The shared rule returns "" only when no open, unmarked thread is left in the lead's root project. The catalog fallback looks only at the selected workspace, which is part of that project, so it now also returns "". Keep R1.8's skip in `resolveViewSessionId`: it is the window view's copy of the same rule.
- [x] R2.4 Regression tests. Write each one first and see it fail:
  - In `apps/desktop/tests/unit/startup-selection.spec.ts`, test `fallback skips a thread waiting to be archived`: one workspace with one unarchived session "lead"; call `resolveSelectedSessionIdFromCatalog(workspaceId, "", sessions, (id) => id === "lead")` and expect `""`. Also call it with `"lead"` as the preferred id and expect `"lead"`. It fails before R2.1 because the fourth argument is ignored and the fallback returns "lead". This is the same path as the stand-down's plain refresh.
  - In `apps/desktop/tests/core/sidebar-quick-answers.spec.ts`, extend `merge and archive from the open lead moves the window off it`. Before answering, call `holdTaskArchive(harness)`. After the existing checks, call `releaseReply()`, poll `readTaskState()` until the stage is "done", call `releaseFinalReply()`, and poll `taskArchiveHeld(harness)` until it is true. By then the stand-down refresh from `set_stage` and the run-end refreshes have all run. Expect `selectedSessionId` to still be `""` and the lead to still have `archivePending`. Then `releaseTaskArchive(harness)` and poll until the lead has an `archivedAt`. Before R2.1 the plain refreshes reselect the lead, so `selectedSessionId` is the lead's id while the archive is held.
- [x] R2.5 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/startup-selection.spec.ts apps/desktop/tests/unit/archive-pending.spec.ts`, the extended core test, every `Verified by` command of `specs/task-archive/spec.md` and `specs/sidebar-quick-answers/spec.md`, and `pnpm check`. Commit this `tasks.md` and the uncommitted `design.md` edit with the fix, and push.
