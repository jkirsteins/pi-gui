# Tasks

Read design.md first. It names every file, key, label, function and test. Write each test before the code it proves, see it fail, then make it pass. Commit and push after each scenario passes; the first commit also adds this change folder. `App.tsx` must stay at or under 1440 lines (lint). Every e2e command below starts with `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background`. The worktree has no `node_modules`: run `pnpm install` first.

## 1. Base

- [x] 1.1 Merge `origin/jk` into this branch (no rebase). Run `pnpm build:shared`.

## 2. Guard (renderer-ipc scenarios "A call outside the action helper fails the check", "The renderer passes the check", "pnpm check runs both renderer IPC guards")

- [x] 2.1 Create `scripts/check-action-helper.test.mjs` with the three tests of design.md Decision 1. Add `scripts/check-action-helper.test.mjs` to the end of the `test:guards` list in the root `package.json`. Run `node --test scripts/check-action-helper.test.mjs`; it fails (no module).
- [x] 2.2 Create `scripts/check-action-helper.mjs` exactly as design.md Decision 1 says, exporting `actionHelperBypasses(root)` and `stateMethodNames(root)`. The fixture test and the wiring test pass. The repo test fails with the 9 sites listed in design.md spike 5.
- [x] 2.3 Rewrite the wrapper in `apps/desktop/src/features/threads/hooks/use-thread-actions.ts` as design.md Decision 2 says. The repo test now reports 4 sites (sidebar 2, workflow board 1, fork 1).

## 3. Sidebar reorder (action-feedback scenarios "A held pinned reorder moves the row at once and a failure puts the old order back" and "A held project reorder moves the folder at once, keeps main's order, and a failure puts the old order back")

- [x] 3.1 Add `SIDEBAR_REORDER_KEY` and `forkThreadKey` to `apps/desktop/src/app/actions/action-keys.ts` (design.md Decision 3).
- [x] 3.2 In `apps/desktop/tests/core/sidebar-ordering.spec.ts`, add the test `a held pinned reorder moves the row at once and a failure puts the old order back`. Reuse `pinThread` and `dragPinnedThreadAfter` from that file. Hold with `slowMainIpc(harness, { channels: [desktopIpc.reorderPinnedSessions], hold: true, failWith: "forced reorder failure" })`. After the drag: `waitForMainIpcCalls(harness, desktopIpc.reorderPinnedSessions, 1)`, the pinned titles are `["Thread A", "Thread B"]`, `readMainIpcReplies` for the channel is 0, and `window.locator(".sidebar__section .section__head").getByRole("status", { name: "Saving order..." })` is visible. Then `await window.evaluate(() => globalThis.window.piApp?.ping())` and check the titles again. Then `releaseMainIpc`; the titles are `["Thread B", "Thread A"]`; an alert in the Threads section (`window.locator(".sidebar__section").getByRole("alert")`) contains "forced reorder failure" and not "Error invoking remote method". `readMainIpcReplies` comes from task 7.1; do that task first if it is not done.
- [x] 3.2a In the same file, add the test `a held project reorder moves the folder at once, keeps main's order, and a failure puts the old order back`. Launch with `initialWorkspaces: [await makeWorkspace("Alpha"), await makeWorkspace("Beta")]` and no threads. Wait until the folder rows (locator in design.md Decision 3 "Sidebar reorder") have text `["Alpha", "Beta"]`; if they start as Beta, Alpha, swap which folder is dragged so the test always moves the second folder first. Write a local `dragFolderOnto(window, source, target)` like `dragPinnedThreadAfter`, using each folder's `.workspace-row__select` box. Then follow the scenario: hold `desktopIpc.reorderWorkspaces` without `failWith`, drag, check rows, `waitForMainIpcCalls(..., 1)`, `readMainIpcReplies` 0, the "Saving order..." status; release; check rows, `getDesktopState(window).workspaceOrder[0]` is Beta's id (from `waitForWorkspaceByPath`), the status count 0. Then hold with `failWith: "forced project reorder failure"`, drag Beta onto Alpha's row again (Alpha is now second, so this moves Beta below it), release, check rows are Beta, Alpha and the alert in `.sidebar__section`.
- [x] 3.3 Change `apps/desktop/src/features/threads/sidebar.tsx` and the `<Sidebar>` props in `App.tsx` as design.md Decision 3 "Sidebar reorder" says, including the removal of `setSnapshot` and `applySnapshotIfNewer`. The new test and the existing `pinned sidebar threads can be reordered and repinned threads return to the top` pass. The guard repo test now reports 2 sites.

## 4. Fork dialog (scenario "A held fork shows progress at once and a failure keeps the dialog open with its error")

- [x] 4.1 In `apps/desktop/tests/core/fork-from-message.spec.ts`, add the test `a held fork shows progress at once and a failure keeps the dialog open with its error`. Copy the setup of the existing test up to the point where `fork-modal` is open. Hold `desktopIpc.forkThread` with `failWith: "forced fork failure"`. Click `fork-modal-confirm`. Check: `waitForMainIpcCalls(..., 1)`, the confirm button is disabled and contains "Forking", `readMainIpcReplies` is 0. Count `.session-row` before the click. Release. Check: `fork-modal` visible, `fork-modal-error` contains "forced fork failure" and not "Error invoking remote method", the confirm button is enabled, `.session-row` count unchanged.
- [x] 4.2 Change `use-tree-fork-modals.tsx` and `App.tsx` as design.md Decision 3 "Fork dialog" says. The new test and `forks a thread from an assistant response into a new sidebar session` pass. The guard repo test now reports 1 site.

## 5. Approve designs (scenario "Held design approvals show progress at once and a failure shows under the button")

- [x] 5.1 In `apps/desktop/tests/core/epic-workflow.spec.ts`, add the test `held design approvals show progress at once and a failure shows under the button`. Copy the setup of `one click approves every listed design and nothing else` up to the visible `workflow-designs` panel with designs A and B. Hold `desktopIpc.respondToHostUiRequest` with `failWith: "forced approval failure"`. Click "Approve 2 designs". Check: `waitForMainIpcCalls(..., 1)`, the button is disabled with `aria-busy="true"`, `designs.getByRole("status", { name: "Approving..." }).first()` is visible, `readMainIpcReplies` is 0. Release. Check: `designs.getByRole("alert").first()` contains "forced approval failure", and `designs.locator(".workflow-board__design strong")` still has text `["A", "B"]`.
- [x] 5.2 Change `workflow-board.tsx` and `App.tsx` as design.md Decision 3 "Approve designs" says. The new test and `one click approves every listed design and nothing else` pass. The guard repo test now passes: `pnpm build:shared && node --test scripts/check-action-helper.test.mjs`.

## 6. One owner per error (scenarios "A failed send shows its error once, under the composer", "Another window on the same thread shows the error in its banner" and "An error belongs to the window whose open request recorded it")

- [x] 6.1 In `apps/desktop/tests/unit/action-error-scope.spec.ts`, add the test `an error belongs to the window whose open request recorded it`: inside `withActionErrorScope(async () => { ownerInside = recordActionError("inside"); setTimeout(() => { ownerLate = recordActionError("late"); resolveLate(); }, 10); return state; }, 7)`, then await the late timer; outside any scope `ownerOutside = recordActionError("outside")`. Expect `ownerInside` 7, `ownerLate` undefined, `ownerOutside` undefined, and the answer's `actionError` "inside".
- [x] 6.2 Create `apps/desktop/tests/core/composer-error-owner.spec.ts` with the test `a failed send shows its error once, under the composer`. Launch with one workspace (`makeWorkspace`, no `testMode`), `createNamedThread(window, "Owner")`. Fill the composer with `/name`, click Send. Expect `window.getByTestId("composer-action-errors")` to contain "Add a thread title after /name.", `window.getByText("Add a thread title after /name.")` to have count 1, and `composer-error-banner` to have count 0. Then emit a `runFailed` event for the selected thread with `emitTestSessionEvent` (as `timeline-overflow.spec.ts` does) with the message "Provider rejected the request", and expect `composer-error-banner` to contain it. Then fill `/name` and click Send, wait for `composer-action-errors` to contain "Add a thread title after /name.", fill `/tree extra` and click Send, and expect `composer-error-banner` to contain "/tree does not take arguments.".
- [x] 6.2a In `apps/desktop/tests/core/multi-window.spec.ts`, add the test `a send error shows inline in the sending window and in the banner of another window on the same thread`. Set up as `mirrors composer draft updates when the same thread is open twice` does (one workspace, thread "Shared error thread", `openWindowViaShortcut`, `expectSelected` on the second window). In the first window fill the composer with `/name` and click Send. Expect: first window `composer-action-errors` contains "Add a thread title after /name." and `composer-error-banner` has count 0; second window `composer-error-banner` contains "Add a thread title after /name." and `composer-action-errors` has count 0.
- [x] 6.3 Make the three tests pass with the main and renderer changes of design.md Decision 4, items 1 to 7.
- [x] 6.4 Move the banner lookups of design.md Decision 5. Run each spec in its table and "stay" list and apply its rule. Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit` too.

## 7. Slow-main walkthrough (scenario "The main flows react at once and show pending states while main is slow")

- [x] 7.1 Add `readMainIpcReplies` to `apps/desktop/tests/helpers/electron-app.ts` and use it in `waitForMainIpcReplies` (design.md Decision 7).
- [x] 7.2 Create `apps/desktop/tests/core/slow-main-walkthrough.spec.ts` with the test of design.md Decision 7. It should pass without product changes beyond this change. If a step fails because the UI waits for main, stop and report the step to the lead; do not change the step.
- [x] 7.2a Update the walkthrough to the reworded scenario: after each thread switch, wait for main's `selectSession` answer and a non-busy `footer.composer` before checking a draft or typing (design.md Decision 7, decision of 2026-12-12). Commit the spec edits of this contract change with it.
- [x] 7.3 Run it 3 times in a row (`--repeat-each=3`); all runs pass.

## 8. Delete updateSnapshot (scenario "No file refers to updateSnapshot")

- [x] 8.1 Apply design.md Decision 8. Run `sh -c '! grep -rn updateSnapshot apps/desktop/src apps/desktop/tests'` and the unit lane.

## 9. Close

- [ ] 9.1 Run every scenario's `Verified by` command, then `pnpm check`. Review the diff for unused imports and dead code (`use-tree-fork-modals.tsx` still needs `applySnapshotIfNewer` for the tree dialog).
- [x] 9.2 In the PR description, list every banner check that moved to `composer-action-errors` or `window-action-errors`, with its spec file and line, and the deleted check at `composer-image-limits.spec.ts:142` (design.md Decision 5).
- [x] 9.3 In the PR description, list the left-out items of design.md.
- [x] 9.4 In the PR description, name TASK-281.27 (instant drafts on thread switch) as the follow-up for the walkthrough's relaxed draft check.

## Review fix round 1

Each task follows its plan in design.md "Review fix round 1". Write or change the test first and see it fail (except for the test-only tasks 9, 10 and 12, where the test change is the fix). Commit the contract edits under `openspec/changes/responsive-ui-closer/` with the first fix. Commit and push after each task.

- [x] R1.1 Findings 1 to 4, guard: extend `scripts/check-action-helper.test.mjs` with the samples and the two extra throw checks of the plan, see the first test fail, then change `scripts/check-action-helper.mjs` as the plan's steps 1 to 10 say (`/tmp/t204r1/fixed.mjs` is a working reference). Check: `node --test scripts/check-action-helper.test.mjs`, all three tests pass.
- [x] R1.2 Finding 6, page owner: add `rendererIdFor`, `rendererId` and the navigation and crash resets to `window-owner.ts`. Pass `windows.rendererId(event.sender)` from `run`, `immediate` and `pickWorkspace`. Rename `ownerWindowId` to `ownerRendererId` and `viewerWindowId` to `viewerRendererId`. Write the test `after a reload the banner shows the error the old page owned` in `composer-error-owner.spec.ts` first.
- [x] R1.3 Finding 5, viewer on every projection: make `viewerRendererId` a required argument of `projectStateForView` (second place) and `getStateForView`. Update every caller the compiler names, as the plan says, including the fake in `tests/unit/window-owner-pushes.spec.ts`. Add the Attach-files cancel step to `a failed send shows its error once, under the composer` first.
- [x] R1.4 Finding 8, approvals: change `epic-workflow.spec.ts` `held design approvals show progress at once and a failure shows under the button` to the plan's two parts, see the held part fail, then change `WorkflowBoard` in `workflow-board.tsx` as the plan says.
- [x] R1.5 Finding 11, two windows: change `multi-window.spec.ts` `a send error shows inline in the sending window and in the banner of another window on the same thread` as the plan says. It must pass on the R1.2 and R1.3 code. To prove it can fail, temporarily change `App.tsx` so the banner is hidden whenever its text equals a visible inline alert text instead of using the flag, see the held-answer check fail, and revert.
- [x] R1.6 Finding 9: reorder the success checks in `sidebar-ordering.spec.ts` `a held project reorder moves the folder at once, keeps main's order, and a failure puts the old order back` as the plan says.
- [x] R1.7 Finding 10: add the call-count wait to `beforeMainAnswers` and `switchTo` in `slow-main-walkthrough.spec.ts`. Run it with `--repeat-each=3`.
- [x] R1.8 Finding 12: add `waitForTimelineLayout(window)` to the fork test in `fork-from-message.spec.ts` before the hover.
- [x] R1.9 Run every scenario's `Verified by` command, the unit lane and `pnpm check`. In the PR description, add the new scenario and the three reworded ones.

Refuted:

- Finding 7 (sidebar patches): main runs both reorder channels one at a time in its window queue (`run` -> `windows.runStateAction` -> `enqueueAction`, `window-owner.ts` lines 291 and 535) and answers them in order. So a newer drag's answer can never arrive before an older drag's answer. The probe needed the `holdReply` test hook. No change.

## Review fix round 2

Each task follows its plan in design.md "Review fix round 2". Write the test change first and see it fail. Commit the contract edits under `openspec/changes/responsive-ui-closer/` with the first fix. Commit and push after each task.

- [x] R2.1 Findings 1 to 3, guard: append the plan's six `SAMPLE` lines and the `lazy.ts` throw check to `scripts/check-action-helper.test.mjs`, and see the first test fail. Then replace the name resolution in `scripts/check-action-helper.mjs` as the plan's steps 1 to 7 say (`/tmp/t204r2/fixed2.mjs` is a working reference). Check: `node --test scripts/check-action-helper.test.mjs`, all three tests pass, and `node scripts/check-action-helper.mjs` prints "Action helper guard passed.".
- [x] R2.2 Finding 4, approvals after a remount: add the leave-and-return step to `held design approvals show progress at once and a failure shows under the button` in `epic-workflow.spec.ts`, and see it fail. Then add `origin` to `StateActionRequest` and the runner, add `DESIGN_APPROVAL_ORIGIN`, set it in `WorkflowPane`, and replace `submitted` in `WorkflowBoard` with the tracker lookup the plan gives. Run the test and `one click approves every listed design and nothing else`.
- [x] R2.3 Run every scenario's `Verified by` command, the unit lane and `pnpm check`. In the PR description, note the two reworded scenarios of this round.
