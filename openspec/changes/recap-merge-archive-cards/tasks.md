# Tasks

Read `design.md` first. It names every function, signature, message and prompt text. Write each test first and see it fail, then make it pass. Title each test exactly as the quoted name in its scenario's "Verified by" line. Commit and push after each scenario that passes.

Run the plugin tests from `plugins/lifecycle` with `node --test "test/**/*.test.ts"`. Run one scenario with its "Verified by" command from the worktree root.

## 1. Recap body

- [x] 1.1 Write `plugins/lifecycle/test/recap.test.ts` with "the recap lists the known facts and then the summary" and "pull request facts are read from gh output". Then add `plugins/lifecycle/src/recap.ts` with `RECAP_LIMIT`, `PullRequest`, `readPullRequest` and `recapBody` (design Decision 3). Verify both scenario commands pass.

## 2. Summary in set_stage

- [x] 2.1 Add `summary` to `TaskState` and `readState` in `src/state.ts` (Decision 2).
- [x] 2.2 In `plugins/lifecycle/test/lifecycle-close.test.ts`, write "a summary is stored at done and replaced at the current stage" and "a missing, blank, too long or misplaced summary is refused". Then add the `summary` schema property and the validation to `set_stage` in `extensions/lifecycle.ts` (Decision 1). Verify both scenario commands pass.
- [x] 2.3 Update the existing tests that move a task to monitor or done so they pass a `summary`:
  - `test/lifecycle-close.test.ts`: add a `summary` to `complete`, `close` and every `{ stage: "done" }` call, and add the stored `summary` to each `deepEqual` on the saved state.
  - `test/task-done.test.ts`: the `setStage` helper passes a `summary` when the stage is `monitor` or `done`.
  - `apps/desktop/tests/core/task-done-stand-down.spec.ts`: the scripted lead's `set_stage` call passes `summary: "Merged."` with `stage: "done"`.
  Verify with `node --test "test/**/*.test.ts"` in `plugins/lifecycle`.

## 3. Merge card

- [x] 3.1 In `plugins/lifecycle/test/lifecycle-merge-card.test.ts`, write "the merge card shows the pull request, the task facts and the summary". Then change `refreshMergeReady` and `offerMerge` and the monitor `agent_settled` handler (Decision 4). Update the existing tests: the first test in this file compares the title's first line, not the whole title; `test/merge-ready.test.ts` reads `.pr?.number` instead of `.number`. Verify the new scenario command, then the three existing merge card scenario commands, then `node --test test/merge-ready.test.ts test/lifecycle-merge-ready.test.ts` in `plugins/lifecycle`.

## 4. Archive card

- [x] 4.1 In `plugins/lifecycle/test/archive-offer.test.ts`, write "the archive card shows how the task ended, its facts and the summary". Give `startThread` a fake `gh` first on `PATH`, like `lifecycle-merge-card.test.ts` does, that logs each call and prints a reply the test chooses or exits 1. Restore `PATH` after each thread. Then change the archive `agent_settled` handler (Decision 5). Update the existing test that compares `cards[0].question` with `ARCHIVE_QUESTION` to compare the first line. Verify the new scenario command and `node --test test/archive-offer.test.ts` in `plugins/lifecycle`.

## 5. Lead instructions

- [x] 5.1 In `plugins/lifecycle/test/prompts.test.ts`, write "the lead keeps the backlog in step with the task" and "the lead passes a short summary at monitor and done". Then edit `plugins/lifecycle/prompts/lead.md` exactly as Decision 6 says. Verify both scenario commands pass and `node --test test/prompts.test.ts` in `plugins/lifecycle` passes, including "the lead picks one of three endings and moves to done without asking" and "the lead marks the pull request ready only after review".

## 6. Whole checks

- [x] 6.1 Run `node --test "test/**/*.test.ts"` in `plugins/lifecycle`, `pnpm typecheck` and `pnpm lint` from the worktree root. Fix what fails.
- [x] 6.2 Run the desktop e2e specs that touch these cards and `set_stage`: `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/merge-card.spec.ts apps/desktop/tests/core/archive-finished-task.spec.ts apps/desktop/tests/core/task-done-stand-down.spec.ts`. They must pass unchanged apart from task 2.3. Report the result.

## Review fix round 1

Build these only after the user approves the changed specs (design.md, "Review fix round 1", "Contract changes"). Every fix is decided in that section; follow it exactly. Write or change each test first and see it fail on the current code, then make it pass. Commit and push after each task.

- [x] R1.1 Readiness check keeps newer state (finding 1). Add "the readiness check keeps a summary written while it runs" to `plugins/lifecycle/test/merge-ready.test.ts` ("Fix 1 test"). See it fail. Then change `refreshMergeReady` ("Fix 1"). Verify its scenario command and `node --test test/merge-ready.test.ts test/lifecycle-merge-ready.test.ts` in `plugins/lifecycle`.
- [x] R1.2 Literal fact values (finding 4). Rewrite "the recap lists the known facts and then the summary" and "pull request facts are read from gh output" in `test/recap.test.ts` to the new scenarios. Then add `markdownText`, `toPullRequest`, the link rule and the new pull request line to `src/recap.ts` ("Fix 4", and the `toPullRequest` split in "Fix 2"). Verify both scenario commands.
- [x] R1.3 One `gh` call for the merge card (finding 5). Change the fake `gh` and the test "the merge card shows the pull request, the task facts and the summary" ("Fix 5"). Verify its scenario command and the other merge card scenario commands.
- [x] R1.4 Gate-free refresh and call logging (findings 3 and 7). Change the `lifecycle-close.test.ts` fixture, rewrite "a summary is stored at done and replaced at the current stage", and add the `gh` call checks to "a missing, blank, too long or misplaced summary is refused" ("Fix 7"). See the first fail. Then change the `closing` branch and the `reason` and `summary` descriptions in `extensions/lifecycle.ts` ("Fix 3"). Verify both scenario commands and every test in `lifecycle-close.test.ts`.
- [x] R1.5 Pull request stored at done, archive card without `gh` (findings 2 and 6). Add "entering done as merged stores the pull request" to `lifecycle-close.test.ts` and rewrite "the archive card shows how the task ended, its facts and the summary" in `archive-offer.test.ts` ("Fix 6"). See both fail. Then make the `state.ts`, `gates.ts` and `extensions/lifecycle.ts` changes and delete `viewPullRequest` ("Fix 2"). Verify both scenario commands, `node --test test/archive-offer.test.ts test/gates.test.ts test/state.test.ts`, and `node --test test/lifecycle-close.test.ts` in `plugins/lifecycle`.
- [x] R1.6 Backlog upkeep only with a backlog, and no question at a closed ending (findings 8 and 9). Rewrite "the lead keeps the backlog in step with the task" and extend "the lead passes a short summary at monitor and done" in `test/prompts.test.ts`. See them fail. Then add `prompts/lead-backlog.md`, the `add("lead-backlog")` line, and the `lead.md` edits ("Fix 8 and fix 9"). Verify both scenario commands and `node --test test/prompts.test.ts` in `plugins/lifecycle`.
- [x] R1.7 Whole checks. Run `node --test "test/**/*.test.ts"` in `plugins/lifecycle`, and `pnpm typecheck` and `pnpm lint` from the worktree root. Run every "Verified by" command in the change's specs. Then run `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/merge-card.spec.ts apps/desktop/tests/core/archive-finished-task.spec.ts apps/desktop/tests/core/task-done-stand-down.spec.ts`. Report each result.

## Review fix round 2

Build these only after the user approves the new requirement (design.md, "Review fix round 2", "Contract changes"). Follow that section exactly. Write each test change first and see it fail on the current code, then make it pass. Commit and push after each task.

- [x] R2.1 The readiness check drops a stale result (finding 1). Add the test "the readiness check drops its result when the task left monitor" to `plugins/lifecycle/test/merge-ready.test.ts` ("Fix 1"). See it fail. Then add the stage check to `refreshMergeReady` in `src/merge-ready.ts`. Verify its scenario command, then `node --test test/merge-ready.test.ts test/lifecycle-merge-ready.test.ts test/lifecycle-merge-card.test.ts` in `plugins/lifecycle`.
- [x] R2.2 The wrong-stage case carries no summary (finding 2). Change the one case in `plugins/lifecycle/test/lifecycle-close.test.ts` ("Fix 2"). To see that it now tests the guard, delete the `if (target !== "done")` guard from `setStage` in a scratch copy of the plugin outside the worktree, run the scenario command against that copy, and see it fail. Then run `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "ending without merging is refused when it does not apply"` in the worktree and see it pass.
- [ ] R2.3 Whole checks. Run `node --test "test/**/*.test.ts"` in `plugins/lifecycle`, and `pnpm typecheck` and `pnpm lint` from the worktree root. Run every "Verified by" command in the change's specs. Then run `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/merge-card.spec.ts apps/desktop/tests/core/archive-finished-task.spec.ts apps/desktop/tests/core/task-done-stand-down.spec.ts`. Report each result.
