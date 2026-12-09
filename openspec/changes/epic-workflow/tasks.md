# Tasks

## 1. Lifecycle: approval title and build hold

- [x] 1.1 Add `plugins/lifecycle/src/approval-title.ts` exporting `DESIGN_APPROVAL_TITLE_PREFIX = "Approve design: "` (no imports) and build the design card title in `plugins/lifecycle/extensions/lifecycle.ts` from it; verify `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-approval.test.ts "set_stage asks to approve the design with the change as tabs"` still passes
- [x] 1.2 Add `readBuildWaits(root)` to `plugins/lifecycle/src/state.ts` and the build hold and skip-when-unchanged logic to `set_stage` into build for Spec tasks (design.md decision 6); write `plugins/lifecycle/test/lifecycle-build-wait.test.ts` with "an approved design waits for its order-only dependencies" first, modelled on `lifecycle-approval.test.ts`, and verify it passes

## 2. Main process: store, scheduler, tool

- [x] 2.1 Add `parentTaskId` to `BacklogTaskSummary` (`apps/desktop/contracts/backlog.ts`) and to `toSummary` in `apps/desktop/electron/platform/backlog/backlog-cli.ts`
- [x] 2.2 Add `apps/desktop/electron/workflows/workflow-scheduler.ts` with `subtaskResult` and `nextStarts`; write `apps/desktop/tests/unit/workflow-scheduler.spec.ts` with "start and wait decisions" and "a subtask's result comes from its lead's task state" first, and verify they pass
- [x] 2.3 Add `apps/desktop/electron/workflows/workflow-store.ts` (`workflows.json`, version 1) and the `workflows` slice in `apps/desktop/contracts/desktop-state.ts`
- [x] 2.4 Add `propose_epic_plan` in `apps/desktop/electron/workflows/workflow-runtime.ts`, registered next to the orchestration tools; write `apps/desktop/tests/unit/workflow-plan.spec.ts` with "plans that are refused or declined store nothing" first, and verify it passes

## 3. Main process: runner

- [x] 3.1 Factor the worktree-and-session part of `startThread` in `apps/desktop/electron/workspace/app-store-worktree.ts` into a function that takes a start point and leaves the selection alone; `startThread` keeps its behaviour
- [x] 3.2 Add `apps/desktop/electron/workflows/app-store-workflows.ts`: the serial tick, lead start, build-waits file and release (design.md decisions 3 and 6); wire the tick to app start, plan approval, a 60 second timer and a `tickWorkflows` test hook in `apps/desktop/electron/main.ts`
- [x] 3.3 Write `apps/desktop/tests/unit/workflow-build-waits.spec.ts` with "the runner writes and releases the build hold" (temporary repository with a bare `origin`, fake session start and message delivery) first, and verify it passes

## 4. Renderer

- [x] 4.1 Add workflow -> lead links to the links passed to `nestThreads` in `apps/desktop/src/features/threads/thread-groups.ts`, and the `.session-row__workflow` "Workflow" badge in `apps/desktop/src/features/threads/sidebar.tsx`
- [x] 4.2 Add `apps/desktop/src/features/workflows/workflow-board.tsx` (rows, statuses, row click opens the lead, "Designs ready for approval" with "Approve N designs" through the shared action helper) and show it above the timeline for a workflow thread

## 5. End-to-end

- [x] 5.1 Write `apps/desktop/tests/core/epic-workflow.spec.ts`: a git project with OpenSpec, a bare `origin`, the fake `backlog` CLI from `apps/desktop/tests/helpers/backlog-fixtures.ts` with a TASK-1 list, and a scripted provider that calls `propose_epic_plan` on the workflow request and answers other messages with text. Add, in order, "the plan card makes the thread a workflow thread", "leads start in their own worktrees and nest under the workflow", "dependents start after the merge, also after a restart", "board statuses" and "one click approves every listed design and nothing else" (inject cards with `emitTestSessionEvent` as in `question-cards.spec.ts`; use `tickWorkflows` instead of waiting for the timer); verify each passes
- [x] 5.2 Run `openspec validate epic-workflow --strict` and the baseline checks in `docs/ci-baseline.md` (`pnpm check`), and verify they pass
