## Context

`update_epic_plan` (`createUpdateEpicPlanTool` in `apps/desktop/electron/workflows/workflow-runtime.ts`) builds a `PlanChange`, checks it with `changePlan` (`apps/desktop/contracts/workflows.ts`), shows a card, and calls the bridge `changeWorkflow`. In main, `changeWorkflow` (`apps/desktop/electron/workflows/app-store-workflows.ts`) compares the `seen` map with the saved workflow, runs `changePlan` again and saves. `AppStore.changeWorkflow` starts a runner pass after a save.

## Decisions

### The tool builds the added nodes; main only appends them

Main has no backlog in `changeWorkflow`. So the tool reads the backlog with `deps.loadBacklog`, checks each added ID, and builds the full new nodes. `PlanChange.add` carries them as `{ taskId, title, ordinal, status }`. `changePlan` appends them with `waitsOn: []` and then runs the existing rules on the whole list. So `edges`, `drop`, the "has already started" rule and the cycle check apply to added nodes with no new code.

- Title: the backlog title.
- Ordinal: `task.ordinal`, or else the index of the task among the parent's subtasks in backlog order. This is the same rule as in `propose_epic_plan`.
- Status: `merged` when the backlog status equals the last entry of `backlog.statuses`, else `waiting`. Same rule as in `propose_epic_plan`.

The tool reads the backlog only when `add` is not empty. Other plan changes keep working when the backlog cannot be read.

### Refusals

- In the tool, before the card: an ID that is not a backlog task whose `parentTaskId` is the workflow's parent gives "<ID> is not a subtask of <parent>.". An ID that is already a node gives "<ID> is already in the workflow.". An ID named twice in `add` gives "<ID> is named twice in add.".
- In `changePlan`: an added ID that is already a node gives "<ID> is already in the workflow.". This is the same rule as in the tool. It runs again in main against the saved workflow.

### Out-of-date check needs no new code

`changeWorkflow` refuses when `workflow.nodes.length` differs from the number of `seen` entries, or when a node's status differs from `seen`. `seen` holds only the nodes the card showed. When a parallel call adds a subtask while the card is open, the saved workflow has one node more, so the check refuses. The `changePlan` rule above is a second guard. The test covers this case.

### Runner needs no new code

`nextStarts` (`workflow-scheduler.ts`) reads `workflow.nodes` from the saved record. It starts every waiting node whose `waitsOn` are all merged. An added node has the same shape as any other node, so it starts the same way. The runner test proves it through `changeWorkflow` and one `tick`.

## Assumptions checked

- Read the code of `changePlan`, `changeWorkflow`, `nextStarts`, `startLeads` and `AppStore.changeWorkflow`. They support the decisions above as written.
- Ran `pnpm install --frozen-lockfile` in this worktree. `node_modules` is git-ignored.
- Ran the existing scenario commands that the new ones copy. `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "an approved plan change is saved"`: 1 passed. `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a completed subtask counts as merged, also in a record saved before"`: 1 passed.
- Ran the three new scenario commands on current code. Each printed "Error: No tests found." and exited 1. So Playwright fails when no test matches the filter, and a missing test cannot pass by accident. No rewording is needed.

## Risks

- The workflow agent can now add a subtask that the user did not mean to run. The tool still requires the card, and its description still says to ask with `ask_user` first.
