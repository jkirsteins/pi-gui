# Tasks

## 1. Order logic

- [x] 1.1 Write `apps/desktop/tests/unit/workflow-order.spec.ts` with the test "step, blocker and relation logic" exactly as in the scenario of the same name, and see it fail because the module does not exist
- [x] 1.2 Add `apps/desktop/contracts/workflow-order.ts` with `workflowSteps`, `directBlockers`, `isQueued`, `sharedBlockers` and `relatedTasks` (design.md decision 1), and verify the test passes

## 2. Board

- [x] 2.1 In `apps/desktop/tests/core/epic-workflow.spec.ts`, add the `steps: true` option to `setup()` (design.md "End-to-end fixture"), and write the tests "board steps", "board summary and attention banner" and "board highlights related rows" as in their scenarios. Remove the TASK-1.1 "Done" check from "board statuses". Verify the new tests fail on the current board
- [x] 2.2 Rewrite the board in `apps/desktop/src/features/workflows/workflow-board.tsx`: replace `nodeStatusLabel` with `nodeState` (decision 2), add steps with the stepper, header hint and collapse (decisions 3 and 4), the summary and banner (decision 5), and related-row state (decision 6). Add the test ids and attributes from decisions 2, 4 and 5 (`workflow-status-icon` with `data-icon`, `workflow-status`, `workflow-step-marker`, `workflow-step-line` with `data-complete`, and `role=progressbar` with `aria-valuenow` and `aria-valuemax`). Keep the row click, `node.error`, the designs section and the existing test ids
- [x] 2.3 Update `apps/desktop/src/styles/workflows.css` with the stepper line, markers, progress bars, icons, spinner with `prefers-reduced-motion`, tinted needs-you and failed rows, banner, and relation styles, using only the tokens in decision 7. Keep `max-height: 45%` and `overflow-y: auto` on `.workflow-board`
- [x] 2.4 Verify every test in `apps/desktop/tests/core/epic-workflow.spec.ts` passes, and look at a screenshot of the "board steps" state to compare it with `/tmp/workflow-order-poc/shots/1-steps-variant.png`

## 3. Checks

- [x] 3.1 Run `openspec validate workflow-board-steps --strict` and `pnpm check`, and verify both pass
