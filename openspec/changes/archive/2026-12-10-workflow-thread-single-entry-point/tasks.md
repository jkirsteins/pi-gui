# Tasks

Read `design.md` first. It names every file, function, signature and message text. Write each test first and see it fail, then make it pass. Commit and push after each scenario that passes. Run `pnpm install` once in the worktree before the first desktop test.

Title each test exactly as the `-g` text or the quoted test name of its scenario's "Verified by" line.

## 1. Lifecycle: the workflow lead

- [x] 1.1 Extend `plugins/lifecycle/test/support/harness.ts` as in design "Test details". Write `plugins/lifecycle/test/workflow-lead.test.ts` "a workflow lead gets the workflow rules, and other leads do not". See it fail. Implement design D4 (the lifecycle part: `askUser: true` on the `ask_user` card), D7 (the lifecycle part: the flag, `workflowThread()` and `workflowLead()`) and D8 (the prompt file, the Task state line, `answerText`). Verify the scenario's command passes.
- [x] 1.2 In `plugins/lifecycle/test/archive-offer.test.ts`, add the workflow lead case to "only a lead whose task is at Done is offered the archive" (design "Test details"). See it fail. Implement the archive part of D8. Verify the scenario's command passes.
- [x] 1.3 In `plugins/lifecycle/test/lifecycle-merge-card.test.ts`, write "a workflow lead's ready, green pull request is merged with no card, and a blocked one is not" (design "Test details"). See it fail. Implement D12. Verify the scenario's command passes, then run `node --test "plugins/lifecycle/test/**/*.test.ts"` and fix what fails.

## 2. Where cards are drawn

- [x] 2.1 Add `askUser` to `HostUiRequest` and to the supervisor's `select` (design D4).
- [x] 2.2 Write `apps/desktop/tests/unit/workflow-cards.spec.ts` "a thread outside a workflow keeps its own cards and waiting mark". See it fail. Create `apps/desktop/contracts/workflow-cards.ts` (D1) and use it in `thread-groups.ts` (D3). Verify the scenario's command passes.

## 3. Workflow thread: relay, answer, instructions

- [x] 3.1 Write `apps/desktop/tests/unit/workflow-questions.spec.ts` "only the workflow's own lead questions are relayed and answered, once each". See it fail. Implement D5 and the owner, bridge, host handler, `main.ts` and `DesktopAppStore` parts of D6. Add `pendingDialogs`, `respond`, `isRunning` and `archiveLead` to the fake hosts in `workflow-runner.spec.ts` and any other test that builds a `WorkflowOwnerHost`. Verify the scenario's command passes.
- [x] 3.2 Write `apps/desktop/tests/unit/workflow-agent.spec.ts` "the workflow agent instructions load only in workflow threads". See it fail. Implement D11. Verify the scenario's command passes.
- [x] 3.3 Implement the tool part of D6 (`answer_subtask_question`, `answerRecord`, the `workflow-answer` message). Verify `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts apps/desktop/tests/unit/workflow-plan.spec.ts apps/desktop/tests/unit/workflow-questions.spec.ts apps/desktop/tests/unit/workflow-agent.spec.ts` passes.

## 4. Desktop flows

- [x] 4.1 Implement D7 (the desktop part: `WORKFLOW_LEAD_FLAG`, `appFlags`, `startLead`'s `workflowSessionId`). Write the e2e test "a lead's question is answered through the workflow thread" (design "Test details"). See it fail, then make it pass. Verify the scenario's command passes.
- [x] 4.2 Write the e2e test "a lead's cards are answered in the workflow thread". See it fail. Implement D2 and the board part of D3. Verify the scenario's command passes.
- [x] 4.3 Write the e2e test "a lead thread shows no card and no waiting mark". See it fail. Implement the notification part of D3. Verify the scenario's command passes.
- [x] 4.4 Write the e2e test "finished leads are archived with their workers, closed ones are not". See it fail. Implement D13. Verify the scenario's command passes.
- [x] 4.5 Change the e2e test "board statuses" as in design "Test details". In "dependents start after the merge, also after a restart", TASK-1.2's lead is now archived after the run (D13): expect only TASK-1.3's lead nested under the workflow thread in the sidebar, and TASK-1.2's lead archived, while the state still holds exactly one lead for each. Verify both scenarios' commands pass. Then run the whole file: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts`, which also runs "one click approves every listed design and nothing else".

## 5. Checks

- [x] 5.1 Run `pnpm check` and fix what fails. Run the e2e tests that use question cards, notifications and the archive offer: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts apps/desktop/tests/core/notifications.spec.ts apps/desktop/tests/core/archive-finished-task.spec.ts apps/desktop/tests/core/merge-card.spec.ts`. Run every "Verified by" command of the change once more and report each result.

## Review fix round 1

Read design.md, section "Review fix round 1". Start only after the user has approved the contract changes listed there and the specs hold them. Write each test first and see it fail.

- [x] R1 (F1) Write `apps/desktop/tests/unit/workflow-lead-flag.spec.ts` "only a real workflow lead gets the workflow lead flag". It calls `resolveExtensionFlags`, `withoutWorkflowLeadFlag` (the fork copy) and `flagsForOpening` directly. Implement design F1. Verify the scenario's command passes.
- [x] R2 (F2) Extend "a workflow lead's ready, green pull request is merged with no card, and a blocked one is not" in `plugins/lifecycle/test/lifecycle-merge-card.test.ts`. After the two settles, load the lifecycle extension again on the same worktree and session, fire `session_start`, `agent_start` and `agent_settled`, and expect still exactly one message. Do it the way `/tmp/pi-pr76-review.5zcuad/merge-repro.test.ts` does. Implement design F2. Verify the scenario's command passes.
- [x] R3 (F3) Write "a lead belongs to its workflow before its first run" in `apps/desktop/tests/unit/workflow-runner.spec.ts`. Add `publishWorkflows` to the fake host so that it records `owner.views()` each time it is called. The fake `deliver` to the lead never resolves, and records the last published views at the moment it is called. Check them with `threadCards` and `notificationTarget`, using an app state built from those views and one open confirm card of the lead. Implement design F3. Verify the scenario's command and the whole file pass.
- [x] R4 (F4) Change the e2e test "a lead's cards are answered in the workflow thread" to the new wording: TASK-1.4's lead opens `ctx.ui.input("Which region?")` and logs `{ title, answer }`. Implement design F4. Verify the scenario's command passes.
- [x] R5 (F5) Change the e2e test "a lead thread shows no card and no waiting mark" to the new wording. Inject the text prompt with `emitTestSessionEvent` (`kind: "input"`, `requestId: "r1"`, `title: "Which region?"`). Read the lead's pending cards from the app state. Implement design F5. Verify the scenario's command passes.
- [x] R6 (F6) Add the rejected-answer case to "only the workflow's own lead questions are relayed and answered, once each". The fake `respond` rejects with `new Error("runtime gone")` for one call. Implement design F6. Verify the scenario's command passes.
- [x] R7 (F7, F8) Write `apps/desktop/tests/unit/workflow-archive.spec.ts` "a lead archive that fails or finds the lead busy is tried again later". Build `createWorkflowOwner` with `archiveLead: (ref) => createWorkspaceOwner(fakeStore).archiveFinishedLead(ref)`, as `/tmp/pi-pr76-review.5zcuad/archive-repro.cjs` does. The fake store's `driver.archiveSessionIfIdle` throws when that lead's status is "running", and throws "write failed" on the first call for TASK-1.2's lead. Its `stopThreadRunIfBusy` records the refs it gets. Implement design F7 and F8. Verify the scenario's command passes.
- [x] R8 (F10) Make the sidebar checks in `apps/desktop/tests/unit/workflow-cards.spec.ts` fail when an entry is missing (design F10). Remove L from the built model once by hand and see the test fail, then put L back. Verify the scenario's command passes.
- [x] R9 (F11) Restore TASK-1.2's lead through the sidebar in "finished leads are archived with their workers, closed ones are not" (design F11). Verify the scenario's command passes.
- [x] R10 Run `pnpm check`. Run the whole of `apps/desktop/tests/core/epic-workflow.spec.ts`, and `question-cards.spec.ts`, `notifications.spec.ts`, `archive-finished-task.spec.ts` and `merge-card.spec.ts`, with `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- <files>`. Run `node --test "plugins/lifecycle/test/**/*.test.ts"`. Run every "Verified by" command of the change and report each result.

## Review fix round 2

Read design.md, section "Review fix round 2". Start S1 only after the user has approved the contract change listed there and the spec holds it.

- [x] S1 (G1) In `apps/desktop/tests/unit/workflow-questions.spec.ts`, extend "only the workflow's own lead questions are relayed and answered, once each" with the parallel case. Give the fake `respond` a deferred promise for this case. Start `owner.answerQuestion(wf1, "q1", "Postgres")` and `owner.answerQuestion(wf1, "q1", "SQLite")` without awaiting, then resolve the deferred promise. Expect exactly one `answered: true` result, one refusal that contains "already has an answer", and one `respond` call, whose value is the accepted answer. See it fail. Implement design G1. Verify the scenario's command passes, then the whole file.
- [x] S2 (G2) Do steps 1 to 9 of design G2 exactly. Report the output of the three checks in step 6.
- [x] S3 Run `pnpm check` and every "Verified by" command of the change, and report each result. Then check `git diff --exit-code $(git merge-base HEAD origin/jk) HEAD -- .pi/` once more.
