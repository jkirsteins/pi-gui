# Tasks

## 1. Plugin: outcomes, names and set_stage

- [x] 1.1 In `plugins/lifecycle/src/state.ts` widen `outcome` to `"closed" | "completed"` and keep only those two when reading; replace the state test with "the completed and closed outcomes are saved and read back" in `plugins/lifecycle/test/state.test.ts` and verify it passes
- [x] 1.2 In `plugins/lifecycle/src/roles.ts` make `sessionName` at done return `[Merged]` with no outcome, `[Done]` for completed and `[Closed]` for closed; add "the lead at done is named by how the task ended" to `plugins/lifecycle/test/roles.test.ts` and verify it and "the lead thread is named by stage and task" pass
- [x] 1.3 In `plugins/lifecycle/extensions/lifecycle.ts` accept outcome `completed` alongside `closed`, remove the `ctx.ui.confirm` card and the "did not confirm" reply, echo the reason in the reply, generalise `reopensAsMerged` to any stored outcome, and update the `outcome` enum and the `outcome`/`reason` descriptions; rewrite `plugins/lifecycle/test/lifecycle-close.test.ts` with "completing a task without merging moves it to done without a card", "closing a task without merging moves it to done without a card", "a task whose pull request is closed can be completed or closed", "ending without merging is refused when it does not apply", "the lead can switch a finished task between endings" and "moving a finished task back clears the outcome", removing the old close tests, and verify they pass
- [x] 1.4 Add "a lead whose task was completed without merging is offered the archive" to `plugins/lifecycle/test/archive-offer.test.ts` and verify it passes with the existing closed test
- [x] 1.5 Rewrite the "Closing without merging" section of `plugins/lifecycle/prompts/lead.md` as "Ending without merging" describing the three endings, update the Monitor and Done sections, and replace the prompt test with "the lead picks one of three endings and moves to done without asking" and add "the lead's Done step reports how the task ended" in `plugins/lifecycle/test/prompts.test.ts`; verify them and "the lead's Done step leaves archiving to the app" pass
- [x] 1.6 Verify `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/task-done.test.ts "only a lead entering done signals the app to stand the task down"` still passes

## 2. Desktop: token, tag, badge and status mark

- [x] 2.1 Add `--merged` to `deriveThemeTokens` in `apps/desktop/contracts/theme.ts` (base `#8250df` light, `#a371f7` dark, passed through `deepenForContrast` like the other status colours); add "every preset has a purple merged color" to `apps/desktop/tests/unit/theme.spec.ts` and verify it passes
- [x] 2.2 Add `Merged` to the tags in `apps/desktop/src/features/threads/stage-title.ts`; add "merged tag is split off the title" to `apps/desktop/tests/unit/stage-title.spec.ts` and verify it and "closed tag is split off the title" pass
- [x] 2.3 In `apps/desktop/src/features/threads/thread-groups.ts` treat `Merged` as finished; extend "a finished task's row is never marked waiting" in `apps/desktop/tests/unit/thread-groups.spec.ts` with the two Merged rows and verify it passes
- [x] 2.4 In `StageBadge` in `apps/desktop/src/features/threads/sidebar.tsx` show the stage text as is with label `Stage: <stage>`, and add `.session-row__stage--merged` to `apps/desktop/src/styles/sidebar.css`; in `apps/desktop/tests/core/sidebar-stage-badge.spec.ts` rename the closed shape test to "closed badge reads closed with the same pill shape" and add "merged badge reads merged with the same pill shape", "merged badge is purple in every theme" and "merged badge text is legible"; verify the whole `test:core:sidebar-stage-badge` lane and `apps/desktop/tests/unit/sidebar-stage-badge.spec.ts` pass
- [x] 2.5 Update `apps/desktop/tests/core/archive-finished-task.spec.ts` so the closed lead's badge reads "Closed", and verify "a closed task's lead offers to archive the task" and "a finished task's lead offers to archive the task" pass

## 3. Integration

- [x] 3.1 Run `openspec validate task-ending-badges --strict`, `node plugins/lifecycle/bin/check-specs.mjs` if present, and the baseline checks in `docs/ci-baseline.md`, and verify they pass
