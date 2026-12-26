## Context

Findings from reading the code on branch `jk` (all paths under `apps/desktop/electron/`):

- `windows/window-owner.ts` has one `SerializedActionQueue` (`windows/action-queue.ts`) for the whole app. `runStateAction` and `runStateResultAction` run every action through it. Each queued action first applies its window's view to the store (`beginAction` -> `applyViewToStateOwner`), because the store has one selection. At the end it stores the window's new view (`finishStateAction`) and resets `activeActionWebContentsId` (`endAction`).
- `ipc/register-desktop-ipc.ts` sends almost every channel through `run` -> `runStateAction`. Some use `immediate` (pin, script runs, stop) and skip the queue.
- Phone: in `main.ts`, the phone `archive` command and every `project_command` (`remote/phone-projects.ts` `runAction`) use `runStateAction`. Phone send, steer, queue edits, model and thinking picks and phone starts call the store directly and skip the queue.
- Slow steps inside the queue today:
  - Archive (`workspace/app-store-workspace.ts` `archiveSession` -> `archiveThreads`): per thread `stopThreadRunIfBusy` (ends the run in pi), `cancelPendingDialogsForSession`, `driver.archiveSession`, then `deleteScheduledTasksOfThreads`.
  - Fork (`workspace/app-store-worktree.ts` `forkThread`): `driver.validateForkSession`, `worktreeManager.createWorktree` and `driver.syncWorkspace` for a worktree fork, `driver.forkSession`, `recordWorktree`.
  - Skill and extension toggles (`application/app-store.ts` `withRuntimeUpdate`): the runtime supervisor call, `recordSettingsSelfWrite`, `reloadOpenSessions`, `refreshSessionCommandsFor...`.
  - Runtime reload (`app-store.ts` `refreshRuntime`): `runtimeSupervisor.refreshRuntime`, `reloadOpenSessions`, `refreshSessionCommandsForWorkspace`.
  - Worktree removal (`app-store-worktree.ts` `removeWorktree`): `worktreeManager.removeWorktree` (git) and `driver.closeSession` per thread of the worktree.
- Precedent TASK-281.8 (archived change `2026-12-13-select-thread-loads-outside-window-queue`): a selection starts its history load and does not await it. Its spike 6 showed that a store change made outside a queued action cannot move a window, because pushes are projected through each window's own view. So work outside the queue is safe while it does not change the selection.
- Precedent TASK-257 (archived change `2026-12-11-slash-command-waits-outside-window-queue`): the user chose to refuse the command instead of waiting. It gives no reusable mechanism here.
- `application/action-error-scope.ts` already uses `AsyncLocalStorage` to tie errors to the request that is still running. A slow step that runs in the same async context keeps that scope, so errors still reach the right answer.
- The archive code reads `before.activeView` before its thread steps and uses it after them. After the change, other actions of the same window can run in between. So the code after a slow step must read the view again.
- The phone archive check `archiveIfLive` (`remote/phone-commands.ts`) runs inside the queued action. Today a second phone archive of the same thread runs after the first one ended and is refused with "The thread is archived". The test `a phone archives a thread with the thread it started and is refused an unknown or archived thread` in `tests/core/remote-api.spec.ts` relies on that.
- Test hooks: main exposes `__PI_APP_TEST_HOOKS` in test mode (`main.ts`). The store has a `TestHold` helper (`createTestHold`, `waitOnTestHold` in `app-store.ts`) used by `holdSelectionHydrations`. Tests call hooks with `callHook` (see `tests/core/run-end.spec.ts`). The slow-main control (`slowMainIpc`) delays before the handler runs, so it cannot prove this change.
- Test commands: unit tests run with `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/<file>`. Core e2e tests run with `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- <file> -g "<name>"`. `tests/unit/window-action-queue.spec.ts` already tests the queue.

## Spikes

1. **A queue lease with pause and resume frees the queue and keeps lane order.** In `/tmp/spike-473-20/spike.mjs` I built a queue whose `run` puts a lease `{ pause, resume }` in an `AsyncLocalStorage`, and an `outsideActionQueue(lane, work)` that pauses, waits for the lane, runs the work, frees the lane and resumes. Archive 1 held its step. A queued "startThread" action then finished in 0 ms. Archive 2 on the same lane ran its quick part, and a queued "model" action finished. After the release, the order was: archive 1 step ends, archive 2 step runs, archive 1 finishes, archive 2 finishes. So the queue is free during a slow step, the lane keeps order, and the final states apply in lane order.
2. **The lane wait must come after the pause.** In the spike, archive 2 waited for the lane after it paused, so the "model" action was not held. Waiting for the lane before the pause would hold the queue again.

## Goals / Non-Goals

**Goals:**

- No queued action waits for the slow part of another action, on the desktop or the phone.
- The slow actions keep their answers.
- Slow parts on one project keep their order.

**Non-Goals:**

- Renderer changes.
- Other actions that may be slow, such as unarchive, removing a project, creating a session, adding a project. They were not named. They keep running in the queue.
- Making the slow steps themselves faster.
- Timeouts for a slow step that never ends.

## Decisions

1. **The queue gives each action a lease.** `application/action-queue-lease.ts` holds an `AsyncLocalStorage<ActionQueueLease>` and exports:
   - `interface ActionQueueLease { pause(): void; resume(): Promise<void>; readonly active: boolean }`
   - `runWithLease<T>(lease: ActionQueueLease, action: () => Promise<T>): Promise<T>`
   - `currentLease(): ActionQueueLease | undefined` (returns `undefined` when the stored lease is not active).
   `SerializedActionQueue.run(action, hooks?)` takes optional `hooks: { onPause(): void; onResume(): void }`. It takes a slot at the tail and waits for it. It runs the action inside `runWithLease`. `pause()` frees the slot and calls `onPause`. `resume()` takes a new slot at the tail, waits for it and calls `onResume`. The lease counts pauses: only the first pause frees the slot, and only the last resume takes a new one. When the action settles, the lease frees its slot and becomes inactive. (Replaced in review: the lease follows one rule, "hold the queue exactly when the action is active and no slow step is open", and `resume` waits until that holds again. See `## Review fix round 3` in tasks.md.) The lease lives in `application/` because `windows/` already imports from `application/`.
2. **`outsideActionQueue` runs a slow step.** `application/slow-step.ts` exports `outsideActionQueue<T>(lane: string, work: () => Promise<T>): Promise<T>`. If the call is already inside a slow step (a second `AsyncLocalStorage`), it returns `work()` at once, so nested steps cannot deadlock on their own lane. Otherwise it pauses the current lease (if any), waits for the lane's tail, runs `work`, frees the lane, then awaits `lease.resume()`. The lane chain is a module-level `Map<string, Promise<void>>`; an entry is deleted when its tail is freed and nothing newer is waiting. The work runs in the same async context, so the request's error scope stays open.
3. **`WindowOwner` passes the hooks.** In `runStateAction` and `runStateResultAction`, `onPause` calls `endAction(context.webContentsId, context.previousActionWebContentsId)`. `onResume` sets `context = this.beginAction(window, options)`, which applies the window's current view to the store again. `finishStateAction` runs only once, at the end, as today.
4. **The store runs slow steps through one method.** `AppStore.runSlowStep<T>(lane: string, work: () => Promise<T>): Promise<T>` returns `outsideActionQueue(lane, async () => { await waitOnTestHold(this.slowStepHold); return work(); })`. `WorkspaceOwnerHost` gets `runSlowStep` with the same signature. The lane is the workspace id of the thread or worktree that the action works on.
5. **Which code becomes a slow step.** Everything between the quick checks and the final state:
   - Archive: the `archiveThreads(...)` call in `archiveSession`, lane `target.workspaceId`. After it, `selectionAfterArchive` reads `store.workspaceState()` as it is then, with no `before.activeView` override, because the resumed action has the window's current view.
   - Fork: from `validateForkSession` through `recordWorktree`, lane `input.sourceWorkspaceId`. It returns the session snapshot, `selectedText` and the target workspace. `noteSessionCreated`, `updateSessionConfig`, `recordExtensionFlags`, `setActiveSession`, `reloadTranscriptFromDriver` and `refreshState` stay after it, in the queue, because `setActiveSession` changes the selection.
   - Skill toggle: in `withRuntimeUpdate`, from `action(ws)` through the `refreshSessionCommandsFor...` call, lane `workspaceId`. It returns `reloaded`. Extension toggles, default model and thinking level, scoped models and provider settings call the same `withRuntimeUpdate`, so they get the slow step too; that is a side effect, not a goal of this change.
   - Runtime reload: in `refreshRuntime`, from `runtimeSupervisor.refreshRuntime` through `refreshSessionCommandsForWorkspace`, lane `ws.workspaceId`.
   - Worktree removal: in `removeWorktree`, the `worktreeManager.removeWorktree` call and the `closeSession` loop, lane `input.worktreeId`. This lane is the worktree's workspace id, so it orders with archives of threads in that worktree.
6. **A second desktop archive of an archiving thread is not changed.** Its slow step waits in the lane for the first one, so it runs after the first archive ended, as today. No join is added.
7. **The phone refuses an archiving thread.** `AppStore` gets a public `isArchiving(ref: SessionRef): boolean`, backed by `archivingThreads`. `archiveIfLive` takes `isArchiving` from its store argument. It rejects with "The thread is archived" when the thread is archiving or archived. Without this, the phone check would run while the first archive's step is outside the queue and would not refuse. It also keeps the existing phone test's "one ok, one refused" answer for two archives of one thread.
8. **The test hold.** `AppStore` gets `slowStepHold: TestHold | undefined` and `holdSlowStepsForTest()`, `slowStepHeldForTest(): boolean`, `releaseSlowStepsForTest()`, like `holdSelectionHydrationsForTest`. `main.ts` exposes them as `holdSlowSteps`, `slowStepHeld` and `releaseSlowSteps`. The hold waits inside the slow step, after the queue is paused and the lane is taken. For an archive, the first work in the step is the run stop, so the hold holds the archive's run-stop step inside its handler.

Dropped alternatives:

- One queue per window or per thread. The store has one selection, so actions of different windows must not interleave their view changes. The lease keeps the one queue for state changes.
- Answering slow actions early and finishing in the background. It changes answers and error reporting, which the user ruled out.

## Review bar

The scenario checks prove, through the real Electron app in the core lane and a unit test of the queue:

- While an archive's slow step is held inside its handler, a Start thread answers within 150 ms with its start shown, and a model pick on another thread is applied in main.
- While each of fork, skill toggle, runtime reload and worktree removal holds its slow step, a model pick answers, and each action still gives its result after release.
- While a desktop archive is held, a phone archive of the same thread is refused at once with "The thread is archived".
- Slow steps on one lane run in order, the queue is free during them, final states apply in lane order, nested steps run at once, and a step after its action ended does not touch the queue.

They leave out (accepted risk):

- That every slow call is inside the slow step. The hold sits at the start of the step, so a check cannot see a slow call left before or after it. Review reads the code against Decision 5.
- Extension toggles. They share `withRuntimeUpdate` with the skill toggle.
- Errors raised inside a slow step. They stay in the request's error scope because the step runs in the same async context (see Context); no check fails a slow step.
- Multi-window view changes during a slow step beyond what `beginAction` re-applies.
- Rendering and timing of the renderer's own feedback.

## Risks / Trade-offs

- [A window changes its view while its action's slow step runs] -> The action resumes with the window's current view (Decision 3), and archive reads the view after the step (Decision 5). A fork still selects the new thread at the end, as today.
- [A global extension toggle reloads every project but uses one lane] -> A slow step in another project can overlap it. Today they could not. The runtime supervisor already handles calls from session events outside the queue, so this is accepted.
- [A queued action awaits a promise that only a paused action resolves] -> That would deadlock. No current action does this. A slow step waits for its lane only after it paused the queue (Spike 2).
- [A slow step started by background work keeps an old lease in its async context] -> The lease becomes inactive when its action settles, and `currentLease` ignores it (Decision 1).
