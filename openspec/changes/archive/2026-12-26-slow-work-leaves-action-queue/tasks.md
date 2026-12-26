## 1. The queue lease and slow steps

- [x] 1.1 In `apps/desktop/tests/unit/window-action-queue.spec.ts`, add the test "slow steps of one lane run in order while the queue stays free" as its scenario says. Use `SerializedActionQueue` and `outsideActionQueue` from `electron/application/slow-step.ts`. For the last part, start a slow step from inside another slow step's work on the same lane and check it runs; then keep a function captured inside a finished action, call `outsideActionQueue` from it, and check it runs while another queued action holds the queue. Confirm it fails (the module does not exist yet).
- [x] 1.2 Add `apps/desktop/electron/application/action-queue-lease.ts` and `apps/desktop/electron/application/slow-step.ts` as design.md Decisions 1 and 2 say. Change `SerializedActionQueue.run` in `electron/windows/action-queue.ts` to take the optional hooks and give each action a lease (Decision 1). Keep the existing tests in `window-action-queue.spec.ts` and `action-error-scope.spec.ts` passing.
- [x] 1.3 In `electron/windows/window-owner.ts`, pass the hooks from `runStateAction` and `runStateResultAction` as Decision 3 says.
- [x] 1.4 Run the scenario's `Verified by` command, then `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/window-action-queue.spec.ts apps/desktop/tests/unit/action-error-scope.spec.ts apps/desktop/tests/unit/window-owner-pushes.spec.ts`. Commit with this change folder and push. Open a draft pull request against `jk`.

## 2. Archive holds no other action

- [x] 2.1 Add the test hold (Decision 8): `slowStepHold`, `holdSlowStepsForTest`, `slowStepHeldForTest`, `releaseSlowStepsForTest` in `electron/application/app-store.ts`, and the hooks `holdSlowSteps`, `slowStepHeld`, `releaseSlowSteps` in `electron/main.ts`. Add `runSlowStep` to `AppStore` and to `WorkspaceOwnerHost` (Decision 4), and the public `isArchiving` to `AppStore` (Decision 7). Wire them where the host objects are built in `app-store.ts` (next to `beginArchiving`).
- [x] 2.2 Write `apps/desktop/tests/core/slow-work-outside-queue.spec.ts` with the test "an archive held in its run stop leaves start thread and a model pick free" as its scenario says. Launch like `launchSeeded` in `tests/core/remaining-responsive-actions.spec.ts` (seeded agent dir, so two models exist). Create A and B with `createNamedThread`. Call hooks with the `callHook` pattern from `tests/core/run-end.spec.ts`. Start the archive with `window.evaluate` and do not await it in the page (store the promise on `globalThis`). Time `piApp.startThread` inside `window.evaluate` with `performance.now()`; race it against a 2 second timer so a held call fails the test instead of hanging. Confirm it fails at the Start thread step.
- [x] 2.3 In `electron/workspace/app-store-workspace.ts` `archiveSession`, run `archiveThreads` as a slow step and read the view after it, as Decision 5 says.
- [x] 2.4 In `electron/remote/phone-commands.ts`, make `archiveIfLive` refuse an archiving thread (Decision 7), and pass `isArchiving` from `main.ts` where `archiveIfLive` is called.
- [x] 2.5 Run the scenario's `Verified by` command. Then run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/archive.spec.ts apps/desktop/tests/core/thread-archive-stops-work.spec.ts apps/desktop/tests/core/thread-hierarchy-archive.spec.ts apps/desktop/tests/core/archive-finished-task.spec.ts`. Commit and push.

## 3. A phone archive of an archiving thread is refused at once

- [x] 3.1 In `apps/desktop/tests/core/remote-api.spec.ts`, add the test "a phone archive of a thread that is still archiving is refused at once" as its scenario says. Reuse `launchPhoneApp`, `pairInteractive`, `sendCommand` and `resultOf`. Call the hooks `holdSlowSteps`, `slowStepHeld` and `releaseSlowSteps`. Race `resultOf` against a 2 second timer. Confirm it fails when task 2.3 or 2.4 is reverted locally (do not commit the revert).
- [x] 3.2 Run the scenario's `Verified by` command, then the existing test `a phone archives a thread with the thread it started and is refused an unknown or archived thread` in the same file. Commit and push.

## 4. Fork, toggles, reloads and worktree removal

- [x] 4.1 In `apps/desktop/tests/core/slow-work-outside-queue.spec.ts`, add the test "fork, skill toggle, worktree removal and runtime reload leave the queue free" as its scenario says. Use `makeGitWorkspace`. Seed a skill as `tests/core/skills-settings.spec.ts` does (`.agents/skills/demo-skill/SKILL.md`). Fork with `piApp.forkThread` and `environment: "worktree"` (see `tests/core/fork-from-message.spec.ts` for the input), toggle with `piApp.setSkillEnabled`, reload with `piApp.refreshRuntime`, and remove the fork's worktree with `piApp.removeWorktree` (see `tests/core/worktrees.spec.ts` near line 355). For each action: hold, start it without awaiting, wait for `slowStepHeld`, check the model pick, release, await its answer. Confirm it fails at the fork.
- [x] 4.2 Make the fork, `withRuntimeUpdate`, `refreshRuntime` and `removeWorktree` use `runSlowStep` as Decision 5 says.
- [x] 4.3 Run the scenario's `Verified by` command. Then run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/fork-from-message.spec.ts apps/desktop/tests/core/worktrees.spec.ts apps/desktop/tests/core/worktree-cleanup.spec.ts apps/desktop/tests/core/skills-settings.spec.ts apps/desktop/tests/core/extensions.spec.ts apps/desktop/tests/core/responsive-actions.spec.ts`. Commit and push.

## 5. Close

- [x] 5.1 Run `pnpm check` from the repository root (see `docs/ci-baseline.md`). Review the diff for unused code. Commit and push.

## Review fix round 1

Each test below is a regression test. No scenario text or `Verified by` command changes, except the wording fix in scenario 2 ("Fork, skill toggle, worktree removal and runtime reload leave the queue free"): its last line now says the worktree's folder no longer exists and main's state marks its row `worktreeRemoved`. The test already checks this; do not change the test for it.

- [x] R1.1 (Finding 1, rule 1: demonstrated by the reviewer's failing "detached resume" repro) A detached slow step resumes into a dead action and the queue hangs forever.
  - Test first: in `apps/desktop/tests/unit/window-action-queue.spec.ts`, add `test("a detached slow step whose action ended does not hold the queue")`. Inside `queue.run(action A, hooks)`, start `void outsideActionQueue("D", () => held)` without awaiting it, where `held` is a promise the test resolves, then let A return at once. Queue action B that waits on a second test promise. Resolve `held`, so the step's `resume` takes a slot behind B. Wait until A's promise settled, then resolve B's promise. Then `await queue.run(async () => { events.push("C") })` raced against a 1 second timer. Expect "C" in events and expect A's `onResume` was not called after A settled. Before the fix, `resume` waits behind B, then sets `holding = true` and nobody releases the slot, so C never runs.
  - Fix: in `apps/desktop/electron/windows/action-queue.ts` `resume`, after `await slot.start`, check `active`. If it is false, call `slot.release()` and return without setting `holding` or calling `onResume`. Leave the rest of `run` as it is.
- [x] R1.2 (Finding 2, rule 1: demonstrated by the reviewer's failing repro at line 19) A callback created inside a slow step keeps `insideSlowStep` after the step ended and skips its lane.
  - Test first: in `window-action-queue.spec.ts`, add `test("a callback made inside a slow step waits for its lane after the step ended")`. Inside `outsideActionQueue("L", async () => { later = AsyncResource.bind(() => outsideActionQueue("L", async () => { events.push("later") })) })` (import `AsyncResource` from `node:async_hooks`). After that step returned, start a holder `outsideActionQueue("L", () => holderPromise)` and wait until its work started. Call `later()` without awaiting. After `await new Promise((r) => setTimeout(r, 50))`, expect "later" not in events. Resolve `holderPromise`, await `later`'s promise, and expect "later" in events. Before the fix the call sees `insideSlowStep` and runs at once.
  - Fix: in `apps/desktop/electron/application/slow-step.ts`, make `insideSlowStep` an `AsyncLocalStorage<{ running: boolean }>`. Run the work with `insideSlowStep.run(token, work)` where `token = { running: true }`, and set `token.running = false` in the `finally` block before `release()`. The nested shortcut checks `insideSlowStep.getStore()?.running === true`.
- [x] R1.3 (Finding 7, rule 3: the reviewer's mutant that throws on an inactive stored lease passed the check, and the review bar covers "a step after its action ended does not touch the queue") The late-step part of the scenario 4 test calls a plain closure, so it runs with no lease in its context.
  - Fix the test only: in `"slow steps of one lane run in order while the queue stays free"`, line 107, replace the plain closure with `captured = AsyncResource.bind(() => outsideActionQueue("N", async () => undefined))`, so the call carries the finished action's lease. Keep the rest. Check it by hand once: make `currentLease` in `apps/desktop/electron/application/action-queue-lease.ts` return the stored lease even when it is inactive, and see the test fail (a hang caught by the test timeout, or a wrong event order). Then revert that mutant. The scenario text and its `Verified by` command stay the same.
- [x] R1.4 (Finding 3, rule 2: trigger = start a thread in the same window while archive A is paused; invariant = an action resumes with the window's current view (design Decision 3); consequence = the archive's final state sets `activeView: "threads"` and drops the start view, and the start's handover no longer finds the window showing it) The archive's final selection overwrites a view that the window took while the archive was outside the queue.
  - Test first: in `apps/desktop/tests/unit/archive-family.spec.ts`, add `test("a window that moved while an archive was held keeps its view")`. Call the new `selectionAfterHeldArchive(before, state, target, [])` with `before = { selectedWorkspaceId: "ws", selectedSessionId: "a", activeView: "threads" }`, and with `state` showing `activeView: "thread-start"` with thread "a" still open in workspace "ws". Expect `undefined`. Also call it with `state` equal to `before` (threads view, "a" selected, a second open thread "b"), and expect the same result as `selectionAfterArchive(state, target, [])`. It fails before the fix because the function does not exist. The reviewer's repro showed that `selectionAfterArchive` returns `activeView: "threads"` for the moved input.
  - Fix: in `apps/desktop/contracts/archive-family.ts`, add `export function selectionAfterHeldArchive(before: ArchiveSelection, state: ArchiveFamilyState, target: WorkspaceSessionTarget, family: readonly WorkspaceSessionTarget[]): ArchiveSelection | undefined`. It returns `undefined` when `state.selectedWorkspaceId ?? ""`, `state.selectedSessionId ?? ""` or `state.activeView` differs from `before`. Otherwise it returns `selectionAfterArchive(state, target, family)`. In `apps/desktop/electron/workspace/app-store-workspace.ts` `archiveSession`, build `viewBefore` from `before` (`selectedWorkspaceId ?? ""`, `selectedSessionId ?? ""`, `activeView`) before the slow step. After the step, call `selectionAfterHeldArchive(viewBefore, store.workspaceState(), target, children)`. If it returns a selection, call `store.refreshState({ ...selection, clearLastError: true })`. If it returns `undefined`, call `store.refreshState({ clearLastError: true })`, which keeps the window's current view.
- [x] R1.5 (Finding 4, rule 2: trigger = a phone archive of open child B while a desktop archive of its parent A is held; invariant = the scenario "A phone archive of a thread that is still archiving is refused at once"; consequence = the phone gets ok, and B is archived a second time after the lane frees) Only the target carries the archiving mark, so the phone check does not see that B is being archived.
  - Test first: in `apps/desktop/tests/unit/phone-commands.spec.ts`, add `test("a phone archive of a child whose parent is archiving is refused at once")`. Build a snapshot with open threads "parent" and "child" in workspace "ws", and a `childThreadLinks` entry from parent to child. The store fake has `archivingThreads: () => [{ workspaceId: "ws", sessionId: "parent" }]` and an `archiveSession` that records calls. Expect `archiveIfLive(store, { workspaceId: "ws", sessionId: "child" })` to reject with "The thread is archived" and `archiveSession` not to be called. Before the fix, `isArchiving(child)` is false, so the archive goes ahead.
  - Fix: in `apps/desktop/electron/application/app-store.ts`, change `archivingThreads` from `Set<string>` to `Map<string, SessionRef>` (key `sessionKey(ref)`, value `ref`). Update the `add`, `delete` and `has` calls at lines 1055, 1056, 1107, 1108, 1248 and 7187 to `set(key, ref)`, `delete(key)` and `has(key)`. Add `archivingThreadRefs(): readonly SessionRef[]` that returns `[...this.archivingThreads.values()]`. In `apps/desktop/electron/remote/phone-commands.ts`, replace `isArchiving(ref)` in the `archiveIfLive` store argument with `archivingThreads(): readonly SessionRef[]`. The thread counts as archiving when some `t` in that list equals `ref`, or `archiveFamilyOf(store.snapshot(), t)` (from `contracts/archive-family.ts`) contains `ref` (compare workspace id and session id). In that case it rejects with "The thread is archived". In `apps/desktop/electron/main.ts` line 1525, pass a store argument whose `archivingThreads` is `() => store.archivingThreadRefs()`. If `isArchiving` on `AppStore` has no other caller after this, remove it. Update the existing fakes in `tests/unit/phone-commands.spec.ts` to the new argument. Then run `tests/unit/phone-commands.spec.ts`, `tests/unit/workflow-archive.spec.ts`, `tests/unit/archive-child-threads.spec.ts` and the scenario 3 command.
- [x] R1.6 (Finding 5, rule 2: trigger = removing an orphan worktree whose project was removed from the app; invariant = the requirement says the git work of a worktree removal runs outside the queue; consequence = the `listWorktrees` read and the git subprocesses in `resolveWorktreeProjectRoot` hold the queue, so model picks and every other action wait) The orphan's project root is resolved before the slow step.
  - Test first: add `apps/desktop/tests/unit/remove-worktree-slow-step.spec.ts` with `test("an orphan worktree's project root is resolved inside the slow step")`. In a temp folder, create a git repo with one commit (`git init`, `git commit --allow-empty -m init`) and `git worktree add <repo>-wt`. Call `removeWorktree` from `electron/workspace/app-store-worktree.ts` with a fake `WorkspaceOwnerHost` (cast with `as unknown as WorkspaceOwnerHost`):
    - `workspaceRefFromState` returns `undefined`.
    - `catalogStore.worktrees.getWorktree` returns `{ kind: "linked", workspaceId: <repo>, path: <repo>-wt }`.
    - `catalogStore.worktrees.listWorktrees` records `insideStep` in a list and returns `{ worktrees: [] }`.
    - `runSlowStep` sets `insideStep = true`, runs the work, then sets it back to `false`.
    - `worktreeManager.removeWorktree` and `driver.closeSession` resolve.
    - `catalogStore.sessions.listSessions` returns `{ sessions: [] }`.
    - `withErrorHandling: (fn) => fn()`, `initialize` resolves, `workspaceState` returns `{ workspaces: [], selectedWorkspaceId: "", selectedSessionId: "" }`, and `refreshState` and `withError` resolve with `{}`.
    Expect the recorded list to equal `[true]`. Before the fix it is `[false]`.
  - Fix: in `removeWorktree`, keep `initialize`, `workspaceRefFromState`, `getWorktree`, the `orphanOf` check and `withError` where they are. Inside `withErrorHandling`, move the `rootWorkspace` computation (the `listWorktrees` call and `resolveWorktreeProjectRoot`) into the start of the existing `store.runSlowStep(input.worktreeId, ...)` work, before `worktreeManager.removeWorktree`. Then run the scenario 2 command and `tests/core/worktree-cleanup.spec.ts`.
- [x] R1.7 Commit the spec wording fix in `specs/action-queue/spec.md` and the design note together with the fixes. Run the four `Verified by` commands and `pnpm check`. Push.

Refuted:

- Finding 6 (worktree removal erases the draft of a thread selected while it waited): the code that erases the draft is not on lines this pull request changed. `removeWorktree` in `apps/desktop/electron/workspace/app-store-worktree.ts` (the final `refreshState` with `composerDraft: ""` and `selectedSessionId = state.selectedSessionId` when the selection is not in the worktree) is unchanged against base `9f1fa43bc` (`git diff 9f1fa43bc -- apps/desktop/electron/workspace/app-store-worktree.ts` shows only the `runSlowStep` wrap). On base, removing a worktree from the sidebar while an unrelated thread C with a saved draft is selected already passes `composerDraft: ""` for C, and `resolveComposerDraft` (`app-store.ts` near line 7609) deletes C's draft. So the defect exists without the pause; the pause adds no new kind of fault. It meets none of the blocking rules for this pull request (closest: rule 2, but the line it names is not changed here). It should become a backlog task: "Removing a worktree erases the draft of the selected unrelated thread".

## Review fix round 2

No scenario text or `Verified by` command changes in this round. Each test below is a regression test.

- [x] R2.1 (Finding 6 kept, rule 2, and the user decided it is fixed in this round. Trigger: remove a worktree while one of its threads, A, is shown, then select an unrelated thread B with a saved draft while the removal is paused. Invariant: an action that resumes must not change state that belongs to a selection made while it was paused. Consequence: the final `refreshState` passes `composerDraft: ""` for B, and `resolveComposerDraft` deletes B's saved draft.)
  - Test first: in `apps/desktop/tests/unit/remove-worktree-slow-step.spec.ts`, add `test("a worktree removal keeps the draft of a thread outside the worktree")`. Use the same kind of fake host as the existing test. `workspaceRefFromState` returns `{ workspaceId: "project", path: "/project" }`, so no git runs. `getWorktree` returns `{ kind: "linked", workspaceId: "project", path: "/project-wt" }`. `refreshState` records its options. Make two calls of `removeWorktree(host, { workspaceId: "project", worktreeId: "/project-wt" })`:
    1. `workspaceState` returns `selectedWorkspaceId: "project"` and `selectedSessionId: "b"`. Expect the recorded options to have no `composerDraft` key (`"composerDraft" in options` is false).
    2. `workspaceState` returns `selectedWorkspaceId: "/project-wt"` and `selectedSessionId: "a"`. Expect `composerDraft` to be `""`.
    Before the fix, call 1 records `composerDraft: ""`.
  - Fix: in `apps/desktop/electron/workspace/app-store-worktree.ts` `removeWorktree`, in the last `refreshState` call, replace `composerDraft: "",` with `...(state.selectedWorkspaceId === input.worktreeId ? { composerDraft: "" } : {}),`. Do not change anything else in that call. `state` is the `store.workspaceState()` that is read after the slow step, so it holds the window's current selection. The draft is cleared only when the selection leaves the removed worktree.
- [x] R2.2 (Finding R1 cleanup, rule 1: demonstrated by the reviewer's failing repro `round-one-repros.spec.ts:36`, `nextRan: false`) Two resumes of one finished action share the mutable `slot`, so one resume releases the other's slot and the queue wedges.
  - Test first: in `apps/desktop/tests/unit/window-action-queue.spec.ts`, add `test("two detached resumes of one action release their own slots")`. Copy the body of the reviewer's test `two detached resumes clean up their own slots` from `/tmp/pi-review-263.fKBcaK/tests/unit/round-one-repros.spec.ts` (lines 9 to 37). Replace its last check with `await queue.run(async () => { nextRan = true; })` raced against a 1 second timer, then `expect(nextRan).toBe(true)`. Before the fix the next action never runs.
  - Fix: in `apps/desktop/electron/windows/action-queue.ts` `run`, add `let resuming: Promise<void> | undefined;`. Change `resume` to:
    ```ts
    resume: async () => {
      pauses -= 1;
      if (pauses !== 0 || !active || holding) return;
      resuming ??= (async () => {
        const mine = this.takeSlot();
        await mine.start;
        resuming = undefined;
        if (!active) {
          mine.release();
          return;
        }
        slot = mine;
        holding = true;
        hooks?.onResume();
      })();
      await resuming;
    },
    ```
    So at most one slot is reserved for a resume at a time. A resume that ends after its action settled releases the slot it reserved itself (`mine`), never the shared `slot`. A pause that happens while a resume waits does not free anything, because `holding` is still false. The detached step then runs while the action holds the queue again. That does not wedge the queue. Run the whole `window-action-queue.spec.ts` and `action-error-scope.spec.ts`.
- [x] R2.3 (Finding R1.4 follow-up, rule 2: demonstrated by the reviewer's failing repro `round-one-repros.spec.ts:42`. Trigger: while Start 1 is shown, archive another thread, then click Start 2 in the sidebar while the archive is paused. Invariant: an archive keeps a view the window moved to during the pause (design Decision 3, fix R1.4). Consequence: `selectedStartId` is not compared, so the archive's refresh returns `activeView: "threads"` and drops the Start 2 view and its handover.)
  - Test first: in `apps/desktop/tests/unit/archive-family.spec.ts`, add `test("a window that picked another start while an archive was held keeps its view")`. Use the reviewer's input: `before = { activeView: "thread-start", selectedWorkspaceId: "W", selectedSessionId: "B", selectedStartId: "start-1" }`, `state = { ...before, selectedStartId: "start-2", workspaces: [] }`, target `{ workspaceId: "W", sessionId: "A" }`. Expect `selectionAfterHeldArchive(before, state, target, [])` to be `undefined`. Before the fix it returns `activeView: "threads"`.
  - Fix:
    - In `apps/desktop/contracts/archive-family.ts`, add `readonly selectedStartId?: string;` to `ArchiveFamilyState`. Add `readonly selectedStartId?: string` to the `before` parameter type of `selectionAfterHeldArchive`. Add the check `(state.selectedStartId ?? "") !== (before.selectedStartId ?? "")` to its moved test.
    - In `apps/desktop/electron/application/app-store.ts`, add `selectedStartId: this.state.selectedStartId,` to the `workspaceState: () => ({ ... })` object near line 1006.
    - In `apps/desktop/electron/workspace/app-store-workspace.ts` `archiveSession`, add `selectedStartId: before.selectedStartId ?? "",` to `viewBefore`.
    - Run `archive-family.spec.ts`, then the scenario 1 command and `tests/core/archive.spec.ts`.
- [x] R2.4 Run the four `Verified by` commands and `pnpm check`. Commit and push.

## Review fix round 3

No scenario text or `Verified by` command changes in this round. Every test below is a regression test.

- [x] R3.1 (Finding on `action-queue.ts:54`, rule 1: demonstrated by the reviewer's failing repro `/tmp/pi-review-263.fKBcaK/tests/unit/round-two-repro.spec.ts`, which ends with `quickRan: false, resumed: true`) A reserved resume is adopted after `await mine.start` even when a newer pause arrived while it waited. The queue is then held while a slow step is still open.
  - Root cause: the lease reacts to each event on its own, so the order of events decides what happens. The fix is one rule for the whole lease, checked after every event: **the lease holds the queue exactly when the action is active and no slow step is open (`active && pauses === 0`)**. A `resume()` returns only once that is true again, or once the action has ended. A spike in `/tmp/spike-473-20-r3/s.mjs` passed all of these interleavings with the code below:
    - the reviewer's repro;
    - the round 1 detached resume after the action ended;
    - the round 2 pair of detached resumes;
    - two awaited steps in `Promise.all`;
    - an awaited step while a detached step is open;
    - a bound late callback.
  - Fix: in `apps/desktop/electron/windows/action-queue.ts`, replace the body of `run` after `await slot.start` with this state machine. Keep `takeSlot` as it is.
    ```ts
    let pauses = 0;
    let active = true;
    let holding = true;
    let reserved: { start: Promise<void>; release: () => void } | undefined;
    const waiters: (() => void)[] = [];
    const wake = () => {
      for (const waiter of waiters.splice(0)) waiter();
    };
    // Holds the queue exactly when the action is active and no slow step is open.
    const sync = () => {
      if (!active) {
        if (holding) {
          holding = false;
          slot.release();
        }
        wake();
        return;
      }
      if (pauses > 0 && holding) {
        holding = false;
        hooks?.onPause();
        slot.release();
        return;
      }
      if (pauses === 0 && !holding && !reserved) {
        const mine = this.takeSlot();
        reserved = mine;
        void mine.start.then(() => {
          reserved = undefined;
          if (active && pauses === 0) {
            slot = mine;
            holding = true;
            hooks?.onResume();
            wake();
          } else {
            mine.release();
            sync();
          }
        });
      }
    };
    const lease: ActionQueueLease = {
      get active() {
        return active;
      },
      pause: () => {
        pauses += 1;
        sync();
      },
      resume: async () => {
        pauses -= 1;
        sync();
        if (holding || !active) return;
        await new Promise<void>((resolve) => waiters.push(resolve));
      },
    };
    try {
      return await runWithLease(lease, action);
    } finally {
      active = false;
      sync();
    }
    ```
    Why each interleaving is safe:
    - At most one reservation exists (`!reserved`), so two resumes cannot take two slots (round 2).
    - A reservation that starts while a step is open, or after the action ended, is released at once. It never calls `onResume` (round 1, round 3).
    - When the action ends, its held slot is released and every waiter returns.
    - When the last open step closes, `sync` reserves a slot, and every caller of `resume` waits for it. So code after `await outsideActionQueue(...)` always runs with the queue held, even when another (detached) step was still open when its own step ended.
    - `onPause` and `onResume` always alternate.
    - A waiting `resume` cannot deadlock the queue, because it holds no slot while it waits.
    Remove the `resuming` variable. `outsideActionQueue` in `slow-step.ts` does not change.
  - Tests first: add these to `apps/desktop/tests/unit/window-action-queue.spec.ts`. Each one races its final queued action against a 1 second timer, so a wedge fails instead of hanging.
    1. `test("a pending resume does not take the queue while a newer step is held")`: copy the reviewer's repro body from `/tmp/pi-review-263.fKBcaK/tests/unit/round-two-repro.spec.ts`. Expect `{ quickRan: true, resumed: false }`, then after `endSecond` expect `resumed` to be true. Before the fix it gets `quickRan: false, resumed: true`.
    2. `test("two awaited steps in one action keep the queue free until both end")`: the action awaits `Promise.all` of two steps on lanes "X" and "Y". End X. A queued action C runs while Y is held. End Y. The event order is `pause, x:end, C, y:end, resume, after`.
    3. `test("an awaited step that ends while a detached step is open waits for the queue")`: the action starts `void outsideActionQueue("Y", ...)`, then awaits a step on "X". End X. A queued action C runs, and the action's next line ("after") has not run. End Y. The event order is `pause, x:end, C, y:end, resume, after`.
    The tests from rounds 1 and 2 ("a detached slow step whose action ended does not hold the queue", "two detached resumes of one action release their own slots") and the scenario 4 test must still pass unchanged.
  - Run all of `window-action-queue.spec.ts`, `action-error-scope.spec.ts` and `window-owner-pushes.spec.ts`. Then run the four `Verified by` commands and `pnpm check`. Commit and push.

## Review fix round 4

No scenario text or `Verified by` command changes in this round. Both tests below are regression tests.

- [x] R4.1 (Finding on `action-queue.ts:67`, rule 1: demonstrated by the reviewer's repro `/tmp/pi-review-263.fKBcaK/tests/unit/round-three-repro.spec.ts`, which fails on 1c0a3fcb9 with `error: undefined, nextRan: false`) A synchronous throw from `onResume` skips `wake()`, and `.catch(() => undefined)` swallows it. The awaited slow step never settles, the action keeps its slot, and the queue wedges.
  - I checked every other path in `sync()` for the same fault:
    - `takeSlot()` and `slot.release()` cannot throw: they only create a promise and call a promise's resolve function.
    - The `!active` branch and the "reservation not wanted" branch call no hook.
    - **`onPause` can throw, and it has the same fault.** Today `holding = false; hooks?.onPause(); slot.release();` skips `release()` when the hook throws, so the queue wedges. The throw also escapes `lease.pause()`, which `outsideActionQueue` calls before its `try`. So `pauses` stays raised and `resume()` never runs. R4.1 fixes both hooks.
  - A spike in `/tmp/spike-473-20-r3/e.mjs` ran the code below. With a throwing `onResume`, the action rejected with the hook's error and the next action ran. With a throwing `onPause`, the action rejected with that error, the step's work did not run, the next action ran, and the lane was freed.
  - Fix in `apps/desktop/electron/windows/action-queue.ts` `run`:
    - Change `waiters` to `const waiters: { resolve: () => void; reject: (error: unknown) => void }[] = [];`.
    - Change `wake` to take `failure?: { readonly error: unknown }`. It resolves every waiter, or rejects every waiter with `failure.error` when `failure` is given.
    - In `resume`, wait with `await new Promise<void>((resolve, reject) => waiters.push({ resolve, reject }));`.
    - Move the body of the reservation callback into a named function `const adopt = (mine: { start: Promise<void>; release: () => void }) => { ... }`, declared before `sync`:
      ```ts
      const adopt = (mine: { start: Promise<void>; release: () => void }) => {
        reserved = undefined;
        if (!active || pauses > 0) {
          mine.release();
          sync();
          return;
        }
        slot = mine;
        holding = true;
        let failure: { readonly error: unknown } | undefined;
        try {
          hooks?.onResume();
        } catch (error) {
          failure = { error };
        }
        wake(failure);
      };
      ```
      The `catch` does not swallow the error. It hands the error to every waiter, so the awaited slow step rejects with it. The action then rejects, and the `finally` of `run` (`active = false; sync();`) releases the slot, because `holding` is true.
    - In `sync`, replace the reservation with `void mine.start.then(() => adopt(mine));` and delete `.catch(() => undefined)`. `adopt` cannot throw now, and `mine.start` never rejects (`takeSlot` chains both outcomes). So the `void` promise cannot reject, and `no-floating-promises` accepts the `void`.
    - In the pause branch of `sync`, release before the hook: `holding = false; slot.release(); hooks?.onPause(); return;`. The next action starts only after a microtask, so `onPause` still runs before it. A throw from `onPause` then reaches the caller of `pause()` after the slot is free.
  - Fix in `apps/desktop/electron/application/slow-step.ts` `outsideActionQueue`: move `lease?.pause();` to the first line inside the `try`, after the lane is reserved (`laneTails.set(lane, tail)` stays before the `try`). A throw from `pause()` then still runs the `finally`, which frees the lane and calls `lease.resume()`. That brings `pauses` back to 0 and takes the queue again before the error reaches the action. The lane wait (`await previous`) still comes after the pause (design spike 2).
  - Tests first: add these to `apps/desktop/tests/unit/window-action-queue.spec.ts`:
    1. `test("a failed resume hook rejects its action and releases the queue")`: copy the reviewer's repro body from `/tmp/pi-review-263.fKBcaK/tests/unit/round-three-repro.spec.ts` as it is. Before the fix it gets `error: undefined, nextRan: false`.
    2. `test("a failed pause hook rejects its action and releases the queue")`: run `queue.run(() => outsideActionQueue("P", async () => { workRan = true; }), { onPause() { throw failure; }, onResume() {} })` and catch the error into `error`. Then queue `b = queue.run(async () => { nextRan = true; })` and race `b` against a 1 second timer. Expect `{ error: failure, nextRan: true, workRan: false }`. Then expect that a second `outsideActionQueue("P", async () => "free")` resolves to "free" within 1 second, which shows the lane was freed. Before the fix the slot is never released, so `nextRan` is false.
  - Run all of `window-action-queue.spec.ts`, `action-error-scope.spec.ts` and `window-owner-pushes.spec.ts`, then `pnpm lint`, the four `Verified by` commands and `pnpm check`. Commit and push.
