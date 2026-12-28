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

## 6. Review fix round 1 (design section "Review fix round 1")

- [x] 6.1 Write "a note posted by id is in the thread once and is reported only when it is saved" in `packages/pi-sdk-driver/test/custom-message-transcript.test.mts` and see it fail. Add `appendThreadNoteOnce` to the driver, the protocol list and `runtime-driver.ts`.
- [x] 6.2 Write "a switch to Ask me before the save stops a change with no card" and "a decision entry that was lost after the save is posted later, once" in `workflow-plan.spec.ts` and see them fail. `changeSetup` must give the owner's host the same rule as the tool, and collect entries from `appendNoteOnce`.
- [x] 6.3 Add `decision`, `unpostedDecisions`, the check in `changeWorkflow`, `postDecisions` and `appendNoteOnce` on the host. Remove `record` from `createUpdateEpicPlanTool`. Add `appendNoteOnce` to the other fake hosts.
- [x] 6.4 Run every scenario command of this change again, the typecheck and `pnpm check`.

## 7. Review fix round 2 (design section "Review fix round 2")

- [ ] 7.1 Write "a decision entry is posted only after a write that has it" in `workflow-plan.spec.ts` and see it fail. Write the records in `postDecisions` before the loop, and catch its rejection in `tickOnce`.
- [ ] 7.2 Write "a note whose write failed at the end of a turn is posted again once the thread is idle" in `custom-message-transcript.test.mts` and see it fail. Send again when the session is idle, with `session.sendCustomMessage` called directly.
- [ ] 7.3 Run every scenario command of this change again, both new tests, the typecheck and `pnpm check`.
