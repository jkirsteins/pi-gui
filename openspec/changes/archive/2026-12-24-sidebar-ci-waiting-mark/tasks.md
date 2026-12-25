## 1. Setup

- [x] 1.1 Run `pnpm install` in the worktree (it has no `node_modules`). Commit this change's `openspec/changes/sidebar-ci-waiting-mark/` files with the first scenario's commit.

## 2. Plugin: name the lead "[CI]" (specs/task-stages)

- [x] 2.1 In `plugins/lifecycle/test/merge-ready.test.ts`, write the test `checks pending rule` from its scenario. Reuse the `pr()` and `run()` helpers; add a commit-status helper `status(state)` -> `{ __typename: "StatusContext", state }`. See it fail.
- [x] 2.2 In `plugins/lifecycle/src/merge-ready.ts`, add `export function isCiPending(json: string): boolean` as in design Decision 2. Reuse the `PASSED` set. Run the scenario's `Verified by` command and the whole `merge-ready.test.ts`.
- [x] 2.3 In `plugins/lifecycle/test/lifecycle-merge-ready.test.ts`, write the test `a lead turn settling in monitor names a lead waiting on CI` from its scenario. Copy the setup of the existing test in that file. Read the stored state with `readState(wt)` from `../src/state.ts`. See it fail.
- [x] 2.4 Implement design Decision 3: `ciPending?: boolean` in `TaskState` and its decoder in `plugins/lifecycle/src/state.ts`; the seventh `sessionName` parameter in `plugins/lifecycle/src/roles.ts`; `refreshMergeReady` in `merge-ready.ts`; `nameLead` in `plugins/lifecycle/extensions/lifecycle.ts`. Run both `Verified by` commands of `specs/task-stages/spec.md` and `pnpm --filter pi-lifecycle test`. Commit and push. Open the draft pull request with `--base jk`.

## 3. Renderer: parse and rank the CI state

- [x] 3.1 In `apps/desktop/tests/unit/stage-title.spec.ts`, write `ci tag is split off as merge` from its scenario in `specs/sidebar-stage-badge/spec.md`. See it fail. In `apps/desktop/contracts/stage-title.ts`, add the "CI" tag to the regex only (not to `STAGES`), map it to stage "Merge", and add `ciPending?: true` to the return type, as in the spike in `design.md`. Run its `Verified by` command and the whole `stage-title.spec.ts`. Commit and push.
- [x] 3.2 In `apps/desktop/tests/unit/thread-groups.spec.ts`, write `ci mark priority` from its scenario in `specs/sidebar-child-activity/spec.md`. Import `ciSource`. See it fail.
- [x] 3.3 In `apps/desktop/contracts/thread-groups.ts`, add `"ci"` to `ThreadIndicator`, insert the two CI checks after the nested gate-wait checks in `threadIndicator` (design Decision 5), update its doc comment, and add `ciSource`. Own CI: `splitStageTitle(thread.session.title).ciPending`. Nested CI: `anyNested(thread, (entry) => Boolean(splitStageTitle(entry.session.title).ciPending))`. Run the scenario's `Verified by` command, every `Verified by` command of the modified requirement "Status marks follow a fixed priority", and the whole `thread-groups.spec.ts` and `phone-projection.spec.ts`. Commit and push.

## 4. Sidebar: draw the mark

- [x] 4.1 In `apps/desktop/tests/core/sidebar-child-activity.spec.ts`, give `openScene` a third parameter `childTitle = CHILD_TITLE`, keep it on the `Scene`, and make `setChildStatus` send `scene.childTitle` as the snapshot title. Write `a lead waiting on CI shows the CI mark` from its scenario, with parent title "Epic" and child title "[CI] Ship it". Resolve `--status-running-muted` with the probe-span approach used in `a rolled-up spinner is muted`. See it fail.
- [x] 4.2 Implement design Decision 6 in `apps/desktop/src/features/threads/sidebar.tsx` (the span with its tooltip and the `data-ci-source` row attribute) and `apps/desktop/src/styles/sidebar.css` (the ring, the keyframes and the rolled-up colour). Add no task pill style. Run the scenario's `Verified by` command and `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity`. Commit and push.

## 5. Full chain on the real app

- [x] 5.1 Add the script `"test:core:sidebar-ci-mark": "pnpm build && node scripts/run-core-spec.mjs apps/desktop/tests/core/sidebar-ci-mark.spec.ts"` to `apps/desktop/package.json`.
- [x] 5.2 Create `apps/desktop/tests/core/sidebar-ci-mark.spec.ts` with the test `the lifecycle plugin drives the CI mark` from its scenario. Copy the setup of `launchMonitorTask` and the scripted provider from `apps/desktop/tests/core/merge-card.spec.ts` (drop the held-reply part). The fake `gh` answers `pr list` with the list as there, and every other call with `cat` of a JSON file the test rewrites between turns. Start the lead with `startThreadFromSurface`, send the later messages through the composer, and wait for each assistant reply before checking the row. Find the lead row as `.session-row--active`. Check that it fails when `refreshMergeReady` passes `false` instead of `ciPending` (undo that edit), then run its `Verified by` command. Commit and push.

## 6. Close

- [x] 6.1 Run every `Verified by` command in this change and the baseline checks in `docs/ci-baseline.md` (`pnpm check`). Look at the CI mark next to a spinner in a screenshot from the test run, in light and dark mode. Review the diff for leftovers. Commit and push.

## Review fix round 1

- [x] R1.1 Checks-pending rule misses a failed commit status (rule 3, review bar: "the checks-pending rule on real-shaped `gh` JSON"). In `plugins/lifecycle/test/merge-ready.test.ts`, test `checks pending rule`, add after the `status("ERROR")` line: `assert.equal(isCiPending(pr({}, [status("FAILURE"), inProgress])), false);`. Do not change `isCiPending`; it already returns false here. Why the test is needed: with `isCiPending` changed to skip a `FAILURE` state, the old test passed (reproduced in a scratch copy); the new line fails under that change. Check it: in a scratch copy, change line `else if (!PASSED.has(check.state)) return false;` to also skip `"FAILURE"`, run `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "checks pending rule"` and see it fail; then run it on the real code and see it pass. The scenario "What counts as waiting on CI" in `specs/task-stages/spec.md` now names this case.
- [x] R1.2 Priority check misses an own gate wait (rule 3, review bar: "the full status priority"). In `apps/desktop/tests/unit/thread-groups.spec.ts`, test `ci mark priority`, insert right after the case `{ title: ci, parent: {}, child: { extra: { turnWait: "slot" } }, expected: "slot" }` the case `{ title: ci, parent: { turnWait: "slot" }, expected: "slot" }`. Then change `expect(results[9]?.source).toBe("rolled-up");` to `expect(results[10]?.source).toBe("rolled-up");` and `expect(results[12]?.source).toBeUndefined();` to `expect(results[13]?.source).toBeUndefined();`. Keep the `results[0]` and `results[1]` lines. Do not change `threadIndicator`; it already returns "slot" here. Why: with own gate wait moved below own CI, the old test passed (reviewer reproduced); the new case fails with received "ci". Check it the same way: mutate in a scratch copy, see `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "ci mark priority"` fail, then pass on the real code. The scenario "CI mark priority" in `specs/sidebar-child-activity/spec.md` now names this case.
- [x] R1.3 Commit the two spec edits under `openspec/changes/sidebar-ci-waiting-mark/specs/` together with R1.1 and R1.2. Run both `Verified by` commands above, then push.

