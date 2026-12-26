# Tasks

Read `design.md` first. It names every file, function, signature and text. Write each test first and see it fail, then make it pass. Title each test exactly as the `-g` text of its scenario's "Verified by" line. Commit and push after each scenario that passes. Run `pnpm install` once in the worktree before the first test. Commit this change folder with the first scenario.

## 1. Plan change and tool

- [ ] 1.1 Add `stopLeadTree` to `WorkflowOwnerHost` (design Decision 3) and to every fake host: `apps/desktop/tests/helpers/workflow-runner-fixture.ts`, and the fakes in `workflow-plan.spec.ts`, `workflow-archive.spec.ts`, `workflow-questions.spec.ts`, `thread-pause.spec.ts` and `runtime-bridges.spec.ts` (`async () => undefined` where the test does not care). In `changeSetup` of `workflow-plan.spec.ts`, record each `stopLeadTree` call and each save in one shared event list, and let the test set a stop error. Verify `pnpm --filter @pi-gui/desktop run typecheck`.
- [ ] 1.2 In `workflow-plan.spec.ts`, write "an approved retry is saved". Implement design Decisions 1, 2 and 3 (`PlanChange.retry`, `changePlan` rules, `retryNote`, the tool's `retry` parameter, card lines, description and not-saved reply, and the owner's `changeWorkflow` on the chain with stop, check again, save). Verify the scenario's command.
- [ ] 1.3 In the same file, write "retries that are refused, declined or out of date change nothing". For the fifth case, the fake `confirm` sets TASK-1.2 to merged in the host's record before it returns true. Verify the scenario's command, then the whole file (the existing plan-change tests must still pass).

## 2. Runner

- [ ] 2.1 In `workflow-runner.spec.ts`, write "a retried subtask gets one fresh lead, after its old lead is stopped". Use `makeRepo()` for the project and `leadWith(...)` for task state folders. The fake `stopLeadTree` and `startLead` push `stop <sessionId>` and `start <taskId>` into one list. Build the retry as the board does: `seen` from the saved nodes, `changePlan` with `{ satisfied: [], drop: [], retry: [...], seen }`, and `shown` from `planShape`. Verify the scenario's command.
- [ ] 2.2 In the same file, write "a retry during a pass is never overwritten". The fake `deliver` to `ref("wf")` waits on a promise the test resolves. Start `tick()` without awaiting it, poll until `deliver` was called for `ref("wf")`, write lead-2's state, call `owner.changeWorkflow` without awaiting it, resolve the delivery, then await both. See it fail with `changeWorkflow` off the chain (the retry is saved, then the pass saves TASK-1.2 merged over it). Verify the scenario's command and the whole file.
- [ ] 2.3 Change `endingNotice` line 4 (design Decision 7). In "a failed subtask wakes the workflow thread once", also expect "retry gives it a fresh lead" in the message about TASK-1.2. Verify that scenario's command.

## 3. Board

- [ ] 3.1 In `apps/desktop/tests/core/epic-workflow.spec.ts`, write "retry on the board stops the running lead and its worker and starts a fresh lead". Use `setup({ storeTool: true })`. Start the worker with `runOrchestrationRuntimeTool(s.harness, { sessionRef: lead, toolName: "create_child_thread", ... })` and a prompt that contains `HANG_WORKER`, and poll until it runs. Answer the dialogs with `s.window.waitForEvent("dialog")`, as `sidebar-archive-confirm.spec.ts` does. Call `tickWorkflows(s.harness)` after accepting. Check the sidebar rows with `[data-session-id]`-style locators as "leads start in their own worktrees and nest under the workflow" does for `data-parent-thread`. Use `finishLead(s, "TASK-1.2", "closed")` for the last step. Implement design Decisions 3 (`stopLeadTree` wiring in `DesktopAppStore`), 5 and 6. Verify the scenario's command, then the whole file with `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts`.

## 4. Checks

- [ ] 4.1 Run every "Verified by" command of the change, `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm check`. Fix what fails and report each result.
