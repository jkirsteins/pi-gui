# Tasks

## 1. Fold merged rows

- [x] 1.1 In `apps/desktop/tests/core/epic-workflow.spec.ts`, write the test "merged rows fold inside an open step" exactly as in the scenario of the same name. Use `setupSteps()`, `stepEl`, `stepToggle`, `row`, `finishLead` and `tickWorkflows` as the test "highlight clears when its row's step collapses" does. Read a step's rows as the `data-task-id` values of `stepEl(w, 2).getByTestId("workflow-row")`. Check "above the TASK-1.4 row" with `boundingBox()` (the fold's bottom is at most the row's top). In the test "board statuses", delete the line that expects TASK-1.1 to contain "Done". Run the new test and see it fail on the current board
- [x] 1.2 In `apps/desktop/src/features/workflows/workflow-board.tsx`, add the `unfolded` state, the `visibleNodes(step, number)` helper used for both `shownTasks` and the row list, and the fold button (design.md decisions 1 to 4)
- [x] 1.3 In `apps/desktop/src/styles/workflows.css`, add `.workflow-board__done-fold` (design.md decision 3)
- [x] 1.4 Run every test in `apps/desktop/tests/core/epic-workflow.spec.ts` and verify they all pass

## 2. Checks

- [x] 2.1 Run `openspec validate workflow-board-fold-done-rows --strict` and `pnpm check`, and verify both pass

## Review fix round 1

- [x] RF1.1 (rule 3: the fold absence check ran only while the fully merged Step 1 was collapsed, so a fold button on an open fully merged step passed every test) In `apps/desktop/tests/core/epic-workflow.spec.ts`, test "merged rows fold inside an open step": replace the line `await expect(w.getByTestId("workflow-done-fold")).toHaveCount(0);` with these lines, in this order:
  - `await stepToggle(w, 1).click();`
  - `await expect(stepToggle(w, 1)).toHaveAttribute("aria-expanded", "true");`
  - `await expect(stepEl(w, 1).getByTestId("workflow-row")).toHaveCount(1);`
  - `await expect(row(w, "TASK-1.1")).toBeVisible();`
  - `await expect(w.getByTestId("workflow-done-fold")).toHaveCount(0);`
    Leave the rest of the test as it is. Do not change product code: `hasFold` in `workflow-board.tsx` already returns false for a fully merged step. Prove the test: in a scratch edit, change the fold-button guard in `workflow-board.tsx` (line ~398) from `hasFold(step)` to `hasFold(step) || complete`, run the scenario's Verified by command, and see it fail with "expected 0, received 1"; then revert the scratch edit and see it pass. Commit this test change together with the spec, design and tasks edits under `openspec/changes/workflow-board-fold-done-rows/`.
