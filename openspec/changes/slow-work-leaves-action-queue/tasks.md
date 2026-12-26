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
