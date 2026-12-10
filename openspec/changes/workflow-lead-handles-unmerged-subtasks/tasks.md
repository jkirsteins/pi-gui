# Tasks

Read `design.md` first. It names every file, function, signature and message text. Write each test first and see it fail, then make it pass. Commit and push after each scenario that passes. Run `pnpm install` once in the worktree before the first test.

Title each test exactly as the `-g` text or the quoted name of its scenario's "Verified by" line.

## 1. Lifecycle saves the ending reason

- [x] 1.1 In `plugins/lifecycle/test/lifecycle-close.test.ts`, change the expected state in "completing a task without merging moves it to done without a card" and "closing a task without merging moves it to done without a card" to include `reason: "root cause found"` and `reason: "fixed elsewhere"`. See them fail. Implement design Decision 4. Verify both scenarios' commands and `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts` pass.

## 2. Result rule

- [x] 2.1 In `apps/desktop/tests/unit/workflow-scheduler.spec.ts`, rewrite "a subtask's result comes from its lead's task state" to the ten inputs and results of its scenario. Implement design Decision 1. Verify the scenario's command and "start and wait decisions" pass.

## 3. Runner

- [x] 3.1 In `apps/desktop/tests/unit/workflow-runner.spec.ts`, write "a failed subtask wakes the workflow thread once". Use `makeRepo()` for the project, write each lead's `.pi/task/state.json` into its own temp folder, and record the fake `deliver` calls whose ref is the workflow thread (`ref("wf")`). The fake `deliver` returns a promise that never resolves. Implement design Decisions 2 and 3. Verify the scenario's command passes.
- [x] 3.2 In the same file, write "a completed subtask counts as merged, also in a record saved before". The fake `startLead` returns a new ref and a temp path per call, and `deliver` resolves. Verify the scenario's command passes.
- [x] 3.3 In the same file, write "a lead's brief does not hold up the next start". The fake `startLead` returns `ref("lead-1")` and `ref("lead-2")` with a temp path each. The fake `deliver` never resolves for `lead-1`, rejects with `new Error("session closed")` for `lead-2`, and records calls to `ref("wf")`. Poll for TASK-1.3's failed status and the one message, since they come after the run returns. Implement design Decision 2a. Verify the scenario's command passes, and the whole file passes.

## 4. Plan changes

- [x] 4.1 Implement design Decision 5 in `apps/desktop/contracts/workflows.ts`, moving `hasCycle` and `PlanEdge` out of `workflow-runtime.ts`. Verify with `pnpm --filter @pi-gui/desktop run typecheck`.
- [x] 4.2 In `apps/desktop/tests/unit/workflow-plan.spec.ts`, change the fake bridge of "plans that are refused or declined store nothing" from `hasWorkflow` to `workflowOf`, and expect the fourth reply to contain "update_epic_plan". Implement the bridge of design Decision 7 and the `propose_epic_plan` changes of Decision 6. Verify the scenario's command passes.
- [x] 4.3 In the same file, write "an approved plan change is saved". Build the tool's bridge from a real `createWorkflowOwner` over a fake host: `workflowOf` returns `workflowView` of the host's record for that thread or null, and `changeWorkflow` calls `owner.changeWorkflow`. Implement design Decisions 6 and 8 (the owner method and the `DesktopAppStore` methods). Verify the scenario's command passes.
- [x] 4.4 In the same file, write "plan changes that are refused, declined or out of date change nothing", using the bridge from 4.3. For the last case, the fake `confirm` sets TASK-1.5 to running in the host's record before it returns true. Verify the scenario's command passes.

## 5. Board

- [x] 5.1 In `apps/desktop/tests/core/epic-workflow.spec.ts`, change "board statuses" to expect "Blocked: TASK-1.2 ended without a merge" for TASK-1.3 after the close. Implement design Decision 9. Verify the scenario's command passes, then run the whole file with `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts`.

## 6. Checks

- [x] 6.1 Run `pnpm check` and fix what fails. Run every "Verified by" command of the change once more and report each result.

## Review fix round 1 (simplified: no retry)

The user dropped retry. Read `design.md`, sections "Decisions" and "Review fix round 1", and the list "Changes to the code already pushed". Sections 1 to 6 above are history; where they disagree with `design.md`, `design.md` wins.

- [x] S1 Remove retry: `PlanChange`, `changePlan`, `update_epic_plan` and the plan tests (design Decisions 7 and 8, and "Test details"). Verify "an approved plan change is saved" and "plan changes that are refused, declined or out of date change nothing".
- [x] S2 Runner: revert the re-read in `refreshResults`, make `tell` async and awaited with no `notices` map, remove `briefPending`, `briefing`, `brief` and `briefFailed`, and do `startLeads` as design Decision 4. Update `endingNotice` line 4 (Decision 5) and the `deliverWithoutWaiting` doc comment. In `workflow-runner.spec.ts`, remove the four tests the design names, rewrite "a failed subtask wakes the workflow thread once", and write "a lead cut off before it has its first message fails after a restart". See the new test fail on 03eea76f's runner first. Verify both scenarios' commands and "a completed subtask counts as merged, also in a record saved before", then the whole file.
- [x] S3 Write `apps/desktop/tests/unit/deliver-without-waiting.spec.ts` with "a message to an idle thread returns once its run started" (design "Test details"). Verify its command.
- [x] S4 Run every "Verified by" command of the change, `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm check`. Report each result.

## Review fix round 2

Read `design.md`, section "Review fix round 2", and Decision 3.

- [ ] T1 (finding 1 and 2): write `apps/desktop/tests/unit/workflow-delivery.spec.ts` with "a workflow message is queued, also on an idle thread" and see case 1 fail (it times out). Add `alwaysQueue` to `deliverBackgroundInstruction`, wire the workflow host's `deliver` to it, fix the `WorkflowOwnerHost.deliver` doc comment, remove `deliverWithoutWaiting` and delete `deliver-without-waiting.spec.ts`. Verify the scenario's command and the whole `workflow-runner.spec.ts`.
- [ ] T2 (finding 3): in "a failed subtask wakes the workflow thread once", compare TASK-1.5's saved lead with the ref and path the fake start returned. Verify the scenario's command.
- [ ] T3: run every "Verified by" command of the change, `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm check`. Report each result.
