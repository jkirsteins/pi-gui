# Tasks

The branch already holds the larger version of this change, and the earlier task lists for it are done. These tasks simplify it. Read `design.md` "Decisions" and "Simplification" first; they name every removal and every change.

Title each test exactly as the quoted name in its scenario's "Verified by" line. Write or change each test first and see it fail on the branch code, then make it pass. Commit and push after each task. Run the plugin tests from `plugins/lifecycle` with `node --test "test/**/*.test.ts"`.

## Simplification

- [x] S1 Remove the facts layer and the pull request fields.
  - Delete `src/recap.ts` and `test/recap.test.ts`.
  - Remove `pullRequest` from `src/state.ts`, `MergedGate` and the extra `--json` fields from `src/gates.ts`, and every `pullRequest`, `recapBody` and `MergedGate` use from `extensions/lifecycle.ts` ("Simplification", Remove).
  - Delete the test "entering done as merged stores the pull request" and the `pullRequest` option of `startThread` in `test/archive-offer.test.ts`.
  - Verify with `node --test test/gates.test.ts test/state.test.ts` in `plugins/lifecycle`.
- [x] S2 Summary rules in `set_stage`.
  - In `test/lifecycle-close.test.ts`, rewrite and rename the two summary tests to "a summary is stored when entering done and replaced by a later call" and "a missing, blank or too long summary is refused when entering monitor or done".
  - Then change `setStage` and the `summary` and `reason` descriptions as Decision 1 and "Simplification" say. Remove the refresh block and the "goes only with stage" refusal.
  - Verify both scenario commands and `node --test test/lifecycle-close.test.ts test/task-done.test.ts`.
- [ ] S3 Cards show the pushed pull request and the summary.
  - Add `events.on` to the plugin test fakes that lack it ("Simplification", Change).
  - Replace the old recap tests with "the merge card shows the pull request link and the summary" in `test/lifecycle-merge-card.test.ts` and "the archive card shows the pull request link and the summary" in `test/archive-offer.test.ts`.
  - Then add `src/card-body.ts` and the listener, and change `offerMerge`, the monitor handler and the archive handler (Decision 3).
  - Verify both scenario commands, the four merge card scenario commands in `specs/task-stages/spec.md`, and `node --test test/archive-offer.test.ts`.
- [ ] S4 Readiness check.
  - In `test/merge-ready.test.ts`, change the done case of "the readiness check drops its result when the task left monitor" to the renamed task, and see it fail.
  - Then change `refreshMergeReady` (Decision 4): base `--json` fields, `number` again, and names from `latest.taskName ?? task`. Change "merge readiness is refreshed only in monitor" to read `.number`.
  - Verify both readiness scenario commands and `node --test test/merge-ready.test.ts test/lifecycle-merge-ready.test.ts`.
- [ ] S5 Lead prompt.
  - Update "the lead passes a short summary at monitor and done" in `test/prompts.test.ts` to its scenario, and see it fail.
  - Then replace the summary bullet in `prompts/lead.md` (Decision 5).
  - Verify both role-instructions scenario commands and `node --test test/prompts.test.ts`.
- [ ] S6 App pushes the pull requests.
  - Write `apps/desktop/tests/unit/pull-request-push.spec.ts` with "the orchestration extension pushes the thread's pull requests", and see it fail.
  - Then make the app side changes (Decision 6).
  - Verify its scenario command and `pnpm test:desktop-unit` from the worktree root.
- [ ] S7 The app's merge card shows the pull request.
  - Add "the merge card shows the pull request the app tracks" to `apps/desktop/tests/core/merge-card.spec.ts` ("Simplification", Add on the app side).
  - Verify its scenario command and the whole `merge-card.spec.ts`.
- [ ] S8 Whole checks.
  - Run `node --test "test/**/*.test.ts"` in `plugins/lifecycle`, and `pnpm typecheck` and `pnpm lint` from the worktree root.
  - Run `grep -rnE 'recap\.ts|pullRequest([^s]|$)|readPullRequest|toPullRequest|MergedGate' plugins/lifecycle --include=*.ts`, and confirm it prints nothing (it prints 32 lines on the branch today).
  - Run every "Verified by" command in the change's specs, then `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/merge-card.spec.ts apps/desktop/tests/core/archive-finished-task.spec.ts apps/desktop/tests/core/task-done-stand-down.spec.ts`.
  - Report each result.
