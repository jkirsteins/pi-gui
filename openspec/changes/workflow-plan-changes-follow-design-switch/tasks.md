## 1. Who decides (design decision 1)

- [x] 1.1 Write "only a workflow thread that is no subtask lead decides its plan changes" in `apps/desktop/tests/unit/workflow-plan.spec.ts` and see it fail.
- [x] 1.2 Add `decidesPlanChanges` to `contracts/workflow-cards.ts`, the store, `WorkflowOwnerHost`, `WorkflowRuntimeBridge`, `runtime-bridges.ts` and `main.ts`. Add it to the fake hosts and bridges in the unit tests.

## 2. The tool (design decision 2)

- [x] 2.1 Write the two "on Lead decides ..." unit scenarios in `workflow-plan.spec.ts` and see them fail.
- [x] 2.2 Add `lead_decisions.design`, the no-card path, the decision entry and the card's `decisionType` to `update_epic_plan`. Change the two "while the card was open" reasons in `app-store-workflows.ts` and their asserts.

## 3. Texts (design decision 3)

- [x] 3.1 Write the new scenarios in `workflow-agent.spec.ts` and `workflow-runner.spec.ts` and see them fail.
- [x] 3.2 Change the tool description and snippet, `workflowAgentInstructions` and `endingNotice`.

## 4. Subtitles (design decision 4)

- [x] 4.1 Write "each decision type shows the same subtitle in Settings and in the Decisions control" in `apps/desktop/tests/core/lead-decisions.spec.ts` and see it fail.
- [x] 4.2 Add `DECISION_DESCRIPTIONS`, the row's `description`, and draw it on both surfaces.

## 5. In the app

- [x] 5.1 Write "on Lead decides a plan change shows a decision entry and no card in the app" in `apps/desktop/tests/core/epic-workflow.spec.ts`. The scripted model must pass `lead_decisions.design`.
- [x] 5.2 Run every scenario command of this change, `pnpm --dir apps/desktop run typecheck` and `pnpm check`.
