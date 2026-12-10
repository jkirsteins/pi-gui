# Tasks

Read `design.md` first. It names every function, signature, message and prompt text. Write each test first and see it fail, then make it pass. Title each test exactly as the quoted name in its scenario's "Verified by" line. Commit and push after each scenario that passes.

Run the plugin tests from `plugins/lifecycle` with `node --test "test/**/*.test.ts"`. Run one scenario with its "Verified by" command from the worktree root.

## 1. Recap body

- [ ] 1.1 Write `plugins/lifecycle/test/recap.test.ts` with "the recap lists the known facts and then the summary" and "pull request facts are read from gh output". Then add `plugins/lifecycle/src/recap.ts` with `RECAP_LIMIT`, `PullRequest`, `readPullRequest` and `recapBody` (design Decision 3). Verify both scenario commands pass.

## 2. Summary in set_stage

- [ ] 2.1 Add `summary` to `TaskState` and `readState` in `src/state.ts` (Decision 2).
- [ ] 2.2 In `plugins/lifecycle/test/lifecycle-close.test.ts`, write "a summary is stored at done and replaced at the current stage" and "a missing, blank, too long or misplaced summary is refused". Then add the `summary` schema property and the validation to `set_stage` in `extensions/lifecycle.ts` (Decision 1). Verify both scenario commands pass.
- [ ] 2.3 Update the existing tests that move a task to monitor or done so they pass a `summary`:
  - `test/lifecycle-close.test.ts`: add a `summary` to `complete`, `close` and every `{ stage: "done" }` call, and add the stored `summary` to each `deepEqual` on the saved state.
  - `test/task-done.test.ts`: the `setStage` helper passes a `summary` when the stage is `monitor` or `done`.
  - `apps/desktop/tests/core/task-done-stand-down.spec.ts`: the scripted lead's `set_stage` call passes `summary: "Merged."` with `stage: "done"`.
  Verify with `node --test "test/**/*.test.ts"` in `plugins/lifecycle`.

## 3. Merge card

- [ ] 3.1 In `plugins/lifecycle/test/lifecycle-merge-card.test.ts`, write "the merge card shows the pull request, the task facts and the summary". Then change `refreshMergeReady` and `offerMerge` and the monitor `agent_settled` handler (Decision 4). Update the existing tests: the first test in this file compares the title's first line, not the whole title; `test/merge-ready.test.ts` reads `.pr?.number` instead of `.number`. Verify the new scenario command, then the three existing merge card scenario commands, then `node --test test/merge-ready.test.ts test/lifecycle-merge-ready.test.ts` in `plugins/lifecycle`.

## 4. Archive card

- [ ] 4.1 In `plugins/lifecycle/test/archive-offer.test.ts`, write "the archive card shows how the task ended, its facts and the summary". Give `startThread` a fake `gh` first on `PATH`, like `lifecycle-merge-card.test.ts` does, that logs each call and prints a reply the test chooses or exits 1. Restore `PATH` after each thread. Then change the archive `agent_settled` handler (Decision 5). Update the existing test that compares `cards[0].question` with `ARCHIVE_QUESTION` to compare the first line. Verify the new scenario command and `node --test test/archive-offer.test.ts` in `plugins/lifecycle`.

## 5. Lead instructions

- [ ] 5.1 In `plugins/lifecycle/test/prompts.test.ts`, write "the lead keeps the backlog in step with the task" and "the lead passes a short summary at monitor and done". Then edit `plugins/lifecycle/prompts/lead.md` exactly as Decision 6 says. Verify both scenario commands pass and `node --test test/prompts.test.ts` in `plugins/lifecycle` passes, including "the lead picks one of three endings and moves to done without asking" and "the lead marks the pull request ready only after review".

## 6. Whole checks

- [ ] 6.1 Run `node --test "test/**/*.test.ts"` in `plugins/lifecycle`, `pnpm typecheck` and `pnpm lint` from the worktree root. Fix what fails.
- [ ] 6.2 Run the desktop e2e specs that touch these cards and `set_stage`: `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/merge-card.spec.ts apps/desktop/tests/core/archive-finished-task.spec.ts apps/desktop/tests/core/task-done-stand-down.spec.ts`. They must pass unchanged apart from task 2.3. Report the result.
