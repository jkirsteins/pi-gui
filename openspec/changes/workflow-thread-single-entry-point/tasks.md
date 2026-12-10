# Tasks

Read `design.md` first. It names every file, function, signature and message text. Write each test first and see it fail, then make it pass. Commit and push after each scenario that passes. Run `pnpm install` once in the worktree before the first desktop test.

Title each test exactly as the `-g` text or the quoted test name of its scenario's "Verified by" line.

## 1. Lifecycle: the workflow lead

- [ ] 1.1 Extend `plugins/lifecycle/test/support/harness.ts` as in design "Test details". Write `plugins/lifecycle/test/workflow-lead.test.ts` "a workflow lead gets the workflow rules, and other leads do not". See it fail. Implement design D4 (the lifecycle part: `askUser: true` on the `ask_user` card), D7 (the lifecycle part: the flag, `workflowThread()` and `workflowLead()`) and D8 (the prompt file, the Task state line, `answerText`). Verify the scenario's command passes.
- [ ] 1.2 In `plugins/lifecycle/test/archive-offer.test.ts`, add the workflow lead case to "only a lead whose task is at Done is offered the archive" (design "Test details"). See it fail. Implement the archive part of D8. Verify the scenario's command passes.
- [ ] 1.3 In `plugins/lifecycle/test/lifecycle-merge-card.test.ts`, write "a workflow lead's ready, green pull request is merged with no card, and a blocked one is not" (design "Test details"). See it fail. Implement D12. Verify the scenario's command passes, then run `node --test "plugins/lifecycle/test/**/*.test.ts"` and fix what fails.

## 2. Where cards are drawn

- [ ] 2.1 Add `askUser` to `HostUiRequest` and to the supervisor's `select` (design D4).
- [ ] 2.2 Write `apps/desktop/tests/unit/workflow-cards.spec.ts` "a thread outside a workflow keeps its own cards and waiting mark". See it fail. Create `apps/desktop/contracts/workflow-cards.ts` (D1) and use it in `thread-groups.ts` (D3). Verify the scenario's command passes.

## 3. Workflow thread: relay, answer, instructions

- [ ] 3.1 Write `apps/desktop/tests/unit/workflow-questions.spec.ts` "only the workflow's own lead questions are relayed and answered, once each". See it fail. Implement D5 and the owner, bridge, host handler, `main.ts` and `DesktopAppStore` parts of D6. Add `pendingDialogs`, `respond`, `isRunning` and `archiveLead` to the fake hosts in `workflow-runner.spec.ts` and any other test that builds a `WorkflowOwnerHost`. Verify the scenario's command passes.
- [ ] 3.2 Write `apps/desktop/tests/unit/workflow-agent.spec.ts` "the workflow agent instructions load only in workflow threads". See it fail. Implement D11. Verify the scenario's command passes.
- [ ] 3.3 Implement the tool part of D6 (`answer_subtask_question`, `answerRecord`, the `workflow-answer` message). Verify `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts apps/desktop/tests/unit/workflow-plan.spec.ts apps/desktop/tests/unit/workflow-questions.spec.ts apps/desktop/tests/unit/workflow-agent.spec.ts` passes.

## 4. Desktop flows

- [ ] 4.1 Implement D7 (the desktop part: `WORKFLOW_LEAD_FLAG`, `appFlags`, `startLead`'s `workflowSessionId`). Write the e2e test "a lead's question is answered through the workflow thread" (design "Test details"). See it fail, then make it pass. Verify the scenario's command passes.
- [ ] 4.2 Write the e2e test "a lead's cards are answered in the workflow thread". See it fail. Implement D2 and the board part of D3. Verify the scenario's command passes.
- [ ] 4.3 Write the e2e test "a lead thread shows no card and no waiting mark". See it fail. Implement the notification part of D3. Verify the scenario's command passes.
- [ ] 4.4 Write the e2e test "finished leads are archived with their workers, closed ones are not". See it fail. Implement D13. Verify the scenario's command passes.
- [ ] 4.5 Change the e2e test "board statuses" as in design "Test details". In "dependents start after the merge, also after a restart", TASK-1.2's lead is now archived after the run (D13): expect only TASK-1.3's lead nested under the workflow thread in the sidebar, and TASK-1.2's lead archived, while the state still holds exactly one lead for each. Verify both scenarios' commands pass. Then run the whole file: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts`, which also runs "one click approves every listed design and nothing else".

## 5. Checks

- [ ] 5.1 Run `pnpm check` and fix what fails. Run the e2e tests that use question cards, notifications and the archive offer: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts apps/desktop/tests/core/notifications.spec.ts apps/desktop/tests/core/archive-finished-task.spec.ts apps/desktop/tests/core/merge-card.spec.ts`. Run every "Verified by" command of the change once more and report each result.
