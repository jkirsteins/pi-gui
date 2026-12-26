## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, classes, texts and file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. The text logic (Decisions 1 and 2)

- [x] 1.1 In `apps/desktop/tests/unit/thread-groups.spec.ts`, write "rolled-up workers name roles in order, then count helpers" and "a workflow row names its running subtasks by backlog id" from their scenarios in `specs/sidebar-child-activity/spec.md`. See them fail.
- [x] 1.2 Add `workerRole` and `workflowTaskId` to `ThreadListEntry`, fill them in `buildThreadSidebarModel`, add them to `sameEntry`, and add `rolledUpWorkers`, all in `apps/desktop/contracts/thread-groups.ts`. Run both `Verified by` commands and the whole `apps/desktop/tests/unit/thread-groups.spec.ts`.

## 2. The sidebar row (Decisions 3 to 5)

- [x] 2.1 In `apps/desktop/tests/core/sidebar-child-activity.spec.ts`, write "a parent names its running workers on its backlog line", "a row with no subtitle line gets the text as its own line", "a pinned parent names its running workers on its project label line" and "a workflow row names its running subtasks on its progress line" from their scenarios, on the rigs of Decision 6. See them fail.
- [x] 2.2 Draw the subtitle line and the workers element in `ThreadSessionRow` in `apps/desktop/src/features/threads/sidebar.tsx` as in Decision 3. Add the styles of Decision 4 to `apps/desktop/src/styles/sidebar.css`.
- [x] 2.3 Run the four `Verified by` commands. Then run `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity`, `pnpm --filter @pi-gui/desktop run test:core:sidebar-backlog-task`, and in `apps/desktop/tests/core/epic-workflow.spec.ts` the test "the sidebar row shows workflow progress and updates live". Look at a screenshot of the parent row from the test run.

## 3. Close

- [x] 3.1 Run the baseline checks in `docs/ci-baseline.md` that cover `apps/desktop`. Review the diff for unused code and duplicate paths.

## Review fix round 1

All three blocking findings are accepted.

Finding 1 (timeouts raised to 240s): accepted. The tests guide forbids raising a timeout to get green. The assertions finish in about 2s; the time goes to `harness.close()`. The other tests in this file quit with the same helper inside 60s, and the new tests complete every fake run before closing, so nothing in them should hold quit longer. The slow quits were measured at a load average near 960 (the designer saw 988 at 11:53 today), which slows every Electron test, not only these. Sharing one app across the tests does not fit: each test seeds a different user data dir before launch.

Finding 2 (IPC shortcuts for grouping and pin): accepted. Both controls exist in the product and other core tests use them. The scenarios now name the controls.

Finding 3 (role order not enforced): accepted. No case had Designer and Implementer running together, so swapping them in the iteration passed. Scenario "Roles in fixed order, then a helper count, from any depth" gains case (d): the babysitter, the reviewer, one implementer and the designer run, and no helper runs. Expected text: "Designer, Implementer, Reviewer, PR Babysitter". Setting up the roles in a different order from the result is what makes a swap fail.

- [x] R1.1 In `apps/desktop/tests/unit/thread-groups.spec.ts`, add case (d) to "rolled-up workers name roles in order, then count helpers" as the scenario now says. Prove it bites: in a scratch edit, swap `designer` and `implementer` in `WORKER_ROLES` (or reverse the filter order in `rolledUpWorkers`), see the test fail, and revert. Run the scenario's `Verified by` command.
- [x] R1.2 In `apps/desktop/tests/core/sidebar-child-activity.spec.ts`, in "a row with no subtitle line gets the text as its own line", replace `window.piApp.setThreadGrouping("workspace")` with clicks on "Customize Sidebar", then the "Grouping" menu item, then the "Workspace" menu item radio (`exact: true`), as `responsive-actions.spec.ts` does. Then wait for the folder list (no `.recency-thread-group`).
- [x] R1.3 In "a pinned parent names its running workers on its project label line", replace `window.piApp.setSessionPinned` with a click on the parent row's Pin button (`row.getByRole("button", { name: /^Pin Lead task/ })`, hover the row first if the button only shows on hover). Wait for the row with `data-session-pinned="true"` in the "Pinned threads" region before reading the label.
- [x] R1.4 Set the four new tests' timeouts back to their approved values: 60s for the three single-parent tests, as in the rest of the file, and 120s for "a workflow row names its running subtasks on its progress line", as in Decision 6. Do not raise any other timeout or add retries.
- [x] R1.5 Find what holds quit, if anything. Run `uptime` first. Run the four new tests and "parent shows the running spinner while a child runs" in one run, and read the `[test quit]` stage lines the close helper writes to stderr, with the time of each. If a new test spends clearly longer between `before-quit` and exit than the existing test in the same run, find which quit step it waits on (a fake run still marked running, a workflow tick, the fake backlog CLI) and fix that cause in the test setup or in quit handling, then say what it was. If the new tests quit as fast as the existing one and only the machine load makes all of them slow, report the load average and the per-test quit times, and rerun when the load is normal. Do not change a timeout to pass.
- [x] R1.6 Run the `Verified by` commands of all six scenarios. Commit and push.

## Review fix round 2

The finding is accepted. `whileChildRuns` injects the run again inside `toPass`, so a lost run is retried rather than prevented.

Why the run is lost:
- The test hook applies the fake run to main's state only (`applySessionEventState`). It does not write it to the session catalog on disk, which still says "idle".
- Every `refreshState` rebuilds the session list from the catalog. It keeps a newer status only through `withLiveSessionStatus`, and `liveStatusOf` returns the kept status only while main subscribes to that session (`apps/desktop/electron/conversation/session-state-map.ts`, `liveStatusOf`).
- Main subscribes to a session only when it opens it (`ensureSessionReady` -> `ensureSessionSubscribed`). In `openScene`, only the selected parent is opened. The child never is.
- So any refresh after the injection puts the child back to "idle". Both flaky tests run a refresh just before the injection: the grouping change and the pin each end in `refreshState`, and the renderer shows the new grouping or the pinned row before main's refresh finishes. Startup refreshes (workspace icons, pull requests) can also land late.

In the product a running thread is always subscribed, because main runs it. The fixture should match that: the child must be a session main listens to before the run is injected. Then no refresh can overwrite the run, whenever it lands.

- [x] R2.1 In `apps/desktop/tests/core/sidebar-child-activity.spec.ts`, delete `whileChildRuns` and its comment.
- [x] R2.2 Add a helper in the same file, `listenToChild(scene)`. It clicks the child row's select button and waits with `waitForSelectedSessionReady(window, scene.childRef)`, which means main has opened and subscribed to the child. Then it clicks the parent row and waits with `waitForSelectedSessionReady` for the parent. Call it in "a row with no subtitle line gets the text as its own line" and "a pinned parent names its running workers on its project label line" right after `openScene`, before the grouping change or the pin and before `collapseParent`.
- [x] R2.3 In both tests, inject the run once with `setChildStatus(scene, "running", "child-run")` after the setup steps, then run the checks once, with no retry around the injection.
- [x] R2.4 Prove the fix holds. Run both tests with `--repeat-each=20`; all 40 runs must pass. Then, in a scratch edit not committed, remove the `listenToChild` call from the pinned test and run it with `--repeat-each=10`. Report whether it fails at least once. If it does not fail, say so, and keep the call anyway: the cause is in the code above.
- [x] R2.5 Read the new line under Decision 6 in `design.md` (an injected thread must be opened once first). Run the `Verified by` commands of all six scenarios. Commit and push.
