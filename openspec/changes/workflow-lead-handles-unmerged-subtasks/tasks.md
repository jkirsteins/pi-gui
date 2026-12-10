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

## Review fix round 1

Read `design.md`, section "Review fix round 1". Do the tasks in this order. Messages to the workflow thread now go through a chain, so in every runner test poll (`expect.poll`) for message counts instead of reading them right after `tick()`.

- [ ] R4 (finding 5): add `seen` to `PlanChange`, fill it in `update_epic_plan`, and check it in `changeWorkflow`. Change the last case of "plan changes that are refused, declined or out of date change nothing" to the `edges: []` case. See it fail on the old check, then pass. Verify the scenario's command.
- [ ] R1 (findings 1 and 2): read each node again in `refreshResults`. Write "a change saved during a pass is not overwritten" first. See it fail, then pass. Verify the scenario's command.
- [ ] R2 (finding 3): add `deliverWithoutWaiting` (with its fallback) to the orchestration owner, wire it as the workflow host's `deliver`, and chain `tell` per workflow thread. Write "messages to the workflow thread go one at a time" and change the fake delivery in "a failed subtask wakes the workflow thread once". Verify both scenarios' commands.
- [ ] R3 (finding 4): add `briefPending`, `briefing` and `brief(...)`, and resend in `refreshResults`. Write "a lead cut off before its first message gets it after a restart". Verify its command and "a lead's brief does not hold up the next start".
- [ ] R6 (reviewer NOTE, at most one active lead): add the `activeLeads` check of design R6 (`changePlan`'s third parameter, `owner.activeLeads`, `WorkflowForChange`, `workflowOf`). Add the refusal case `retry` TASK-1.2 to "plan changes that are refused, declined or out of date change nothing", and see it fail before the check. Write `apps/desktop/tests/unit/deliver-without-waiting.spec.ts` with "a first message counts as not sent only when its send failed" (design R6), and see case 1 fail with the R2 fallback taken out. Verify both scenarios' commands, and "leads start in their own worktrees and nest under the workflow" and "dependents start after the merge, also after a restart" with their scenarios' commands.
- [ ] R5 (findings 6, 7 and 8): tighten the three tests as design R5 says. Verify "a completed subtask counts as merged, also in a record saved before", "an approved plan change is saved" and "plan changes that are refused, declined or out of date change nothing".
- [ ] Run every "Verified by" command of the change, `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm check`. Report each result. Do not run the reviewer's repros: they load a bundle built from e1c7bf10.
