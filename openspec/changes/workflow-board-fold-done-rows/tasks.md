# Tasks

## 1. Fold merged rows

- [ ] 1.1 In `apps/desktop/tests/core/epic-workflow.spec.ts`, write the test "merged rows fold inside an open step" exactly as in the scenario of the same name. Use `setupSteps()`, `stepEl`, `stepToggle`, `row`, `finishLead` and `tickWorkflows` as the test "highlight clears when its row's step collapses" does. Read a step's rows as the `data-task-id` values of `stepEl(w, 2).getByTestId("workflow-row")`. Check "above the TASK-1.4 row" with `boundingBox()` (the fold's bottom is at most the row's top). In the test "board statuses", delete the line that expects TASK-1.1 to contain "Done". Run the new test and see it fail on the current board
- [ ] 1.2 In `apps/desktop/src/features/workflows/workflow-board.tsx`, add the `unfolded` state, the `visibleNodes(step, number)` helper used for both `shownTasks` and the row list, and the fold button (design.md decisions 1 to 4)
- [ ] 1.3 In `apps/desktop/src/styles/workflows.css`, add `.workflow-board__done-fold` (design.md decision 3)
- [ ] 1.4 Run every test in `apps/desktop/tests/core/epic-workflow.spec.ts` and verify they all pass

## 2. Checks

- [ ] 2.1 Run `openspec validate workflow-board-fold-done-rows --strict` and `pnpm check`, and verify both pass
