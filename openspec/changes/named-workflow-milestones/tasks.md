## 0. Set up

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario.
- [x] 0.2 Run `pnpm install` in the worktree. It has no `node_modules` yet.

## 1. Tests first (each fails before section 2)

Run each test with the `Verified by` command of its scenario.

- [x] 1.1 `apps/desktop/tests/unit/workflow-order.spec.ts`: add "a step without a milestone name falls back to its number". Import `milestoneName` from `../../contracts/workflow-order`. Assert `milestoneName(["Base", "Features"], 0)` is "Base", `milestoneName(["Base", "Features"], 1)` is "Features" and `milestoneName(undefined, 1)` is "Step 2".
- [x] 1.2 `apps/desktop/tests/unit/workflow-plan.spec.ts`: add "milestone names that do not fit the steps are refused". Build the propose tool like "plans that are refused or declined store nothing". Use the edge "TASK-1.3 waits on TASK-1.2" and run four calls, each in a fresh session id: no `milestones`; `["Base"]`; `["Base", " "]`; `["Base", "Next", "Extra"]`. Assert each reply contains "Step 1: TASK-1.1, TASK-1.2", "Step 2: TASK-1.3" and "No plan was stored", the card list is empty and nothing is saved. Assert `tool.description` contains "outcome" and `tool.parameters.properties.milestones.description` contains "outcome" and "task IDs".
- [x] 1.3 `apps/desktop/tests/unit/workflow-plan.spec.ts`: add "milestone names in plan changes". Use a real `createWorkflowOwner` over an in-memory host, as "an approved plan change is saved" does, and wire the update tool's `workflowOf` and `changeWorkflow` to it. Store a TASK-1 workflow without `milestones`: TASK-1.1 merged, TASK-1.2 failed, TASK-1.3 waiting on TASK-1.2, TASK-1.4 waiting on TASK-1.2. The fake card confirms and records each title and message. Run the five calls of the scenario in order and assert exactly what the scenario says after each. Then call the owner's `changeWorkflow` with `{ satisfied: [], drop: ["TASK-1.4"], seen: <saved statuses> }` and assert `saved` false, the reason contains "give milestones again", and the saved workflow deep-equals the one before.
- [x] 1.4 `apps/desktop/tests/core/epic-workflow.spec.ts`: add a `milestones?: readonly string[]` option to `setup`. Pass it, or the default for the case, as `milestones` in every scripted `propose_epic_plan` call: `["Groundwork", "Core", "Extras", "Finish"]` with `steps`, `["Everything"]` with `noEdges`, and `["Shared base", "Second layer"]` otherwise (also for `twice`). Add the test "milestone names show on the plan card and the board, also after a restart". Do not use `approveWorkflow`, because it confirms without checking the card text. Create the thread, send "Run TASK-1 as a workflow", and assert the `[data-question-card]` contains "Shared base: TASK-1.1, TASK-1.2" and "Second layer: TASK-1.3" before confirming. Then assert what the scenario says about app state, toggles and markers (locate steps with `[data-testid="workflow-step"][data-step="1"]` and its `workflow-step-toggle` and `workflow-step-marker`). Close the harness, relaunch with `launchBacklogFixture(s.fixture, { repositories: [s.project] })` as "dependents start after the merge, also after a restart" does, select the "Epic workflow" thread in the sidebar, and assert both toggle texts again.

## 2. Existing tests that call `propose_epic_plan`

- [x] 2.1 `apps/desktop/tests/unit/workflow-plan.spec.ts`: add a fitting `milestones` list to every existing `propose_epic_plan` call, so each test still reaches the case it checks. The `valid` plan (edge TASK-1.3 waits on TASK-1.2) has 2 steps.
- [x] 2.2 `apps/desktop/tests/unit/runtime-bridges.spec.ts`: add a fitting `milestones` list to the `propose_epic_plan` call of its test.

## 3. Implementation

- [x] 3.1 `apps/desktop/contracts/workflows.ts`: add `readonly milestones?: readonly string[]` to `WorkflowRecord` and to `PlanChange`, each with a one-line comment (index i names step i + 1; the cleaned names the call gave).
- [x] 3.2 `apps/desktop/contracts/workflow-order.ts`: add `milestoneName`, `checkMilestones` and `nextMilestones` exactly as `design.md` describes, with a private helper that writes the step lines `- Step <N>: <IDs>`.
- [x] 3.3 `apps/desktop/electron/workflows/workflow-runtime.ts`:
  - `cardMessage(concurrency, nodes, milestones)`: add the `Milestones:` block from `design.md` when `milestones` is set. Steps come from `workflowSteps(nodes)`.
  - `propose_epic_plan`: add the `milestones` parameter and description text from `design.md` (not in `required`). After the cycle check and building `nodes`, run `checkMilestones(nodes, input.milestones)`; on a string, reply `${refusal}\nNo plan was stored.` Pass the names to `cardMessage` and to `approve` as `milestones`.
  - `update_epic_plan`: add the `milestones` parameter and description text. After `changePlan`, run `nextMilestones(workflow.nodes, nodes, workflow.milestones, input.milestones)`; on a string, reply `${refusal} Nothing was changed.` Put the cleaned names in `change.milestones` only when `input.milestones` was given. Pass the resulting names to `cardMessage`.
- [x] 3.4 `apps/desktop/electron/workflows/app-store-workflows.ts` `changeWorkflow`: after `changePlan`, run `nextMilestones(workflow.nodes, nodes, workflow.milestones, change.milestones)`. On a string, return `{ saved: false, reason }`. Otherwise save the entry with the new `nodes` and with `milestones` set to the result's names, or without the `milestones` key when there are none.
- [x] 3.5 `apps/desktop/src/features/workflows/workflow-board.tsx`: replace `<strong>Step {number}</strong>` with `<strong>{milestoneName(workflow.milestones, index)}</strong>`.

## 4. Verify

- [x] 4.1 Run every `Verified by` command of this change and of the existing `epic-workflow` scenarios whose tests call `propose_epic_plan` or `update_epic_plan`: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts apps/desktop/tests/unit/workflow-order.spec.ts apps/desktop/tests/unit/runtime-bridges.spec.ts`, and `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts`.
- [x] 4.2 Run the repository's typecheck and lint from `docs/ci-baseline.md`.
