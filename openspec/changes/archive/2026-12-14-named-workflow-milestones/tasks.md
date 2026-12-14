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

## Review fix round 1

No scenario text and no `Verified by` command changes in this round. Each fix keeps its scenario and adds or corrects test code.

- [x] R1.1 (finding 1, accepted under rule 1: reproduced) A rename card approved after another change regrouped the steps saves its names over the wrong subtasks. `changeWorkflow` compares statuses only, and `nextMilestones` checks only the count of given names. Fix: the change carries the step groups the card showed next to the names, and saving refuses when the groups differ.
  - `apps/desktop/contracts/workflow-order.ts`: add and export `export const stepIds = (nodes: Nodes): string[][] => workflowSteps(nodes).map((step) => step.map((node) => node.taskId));` above `stepLines`. In `nextMilestones`, delete the local `ids` helper and compare `JSON.stringify(stepIds(before)) === JSON.stringify(stepIds(after))`.
  - `apps/desktop/contracts/workflows.ts`: in `PlanChange`, after `milestones`, add `readonly milestoneSteps?: readonly (readonly string[])[];` with the comment `/** The subtask IDs of each step as the card showed them next to \`milestones\`. */`.
  - `apps/desktop/electron/workflows/workflow-runtime.ts` (`update_epic_plan`): import `stepIds`. Change the line that sets the names to `Object.assign(change, { milestones: next.milestones, milestoneSteps: stepIds(nodes) });`.
  - `apps/desktop/electron/workflows/app-store-workflows.ts` (`changeWorkflow`): import `stepIds`. Right after the `typeof next === "string"` return, add: if `change.milestones` is set and `JSON.stringify(stepIds(nodes)) !== JSON.stringify(change.milestoneSteps)`, return `Promise.resolve({ saved: false, reason: "The steps changed while the card was open." })`.
  - Test: at the end of the test "milestone names in plan changes" in `apps/desktop/tests/unit/workflow-plan.spec.ts`, add this block. Set `state.workflows` to one TASK-1 workflow with `milestones: ["One", "Two"]` and the nodes TASK-1.1 merged, TASK-1.2 waiting, TASK-1.3 waiting on TASK-1.2, TASK-1.4 waiting on TASK-1.2 (ordinal = last digit). Call `setAnswer` (take it from `changeSetup()`) with an async function that calls `owner.changeWorkflow({ workspaceId: "ws", sessionId: "wf" }, { satisfied: [], drop: [], seen: <current statuses>, edges: [{ task: "TASK-1.3", waitsOn: "TASK-1.2" }], milestones: ["One x", "Two x"], milestoneSteps: [["TASK-1.1", "TASK-1.2", "TASK-1.4"], ["TASK-1.3"]] })`, asserts its result is `{ saved: true }`, and returns true. Then `await run({ milestones: ["One", "Two renamed"] })`. Assert the reply contains "The steps changed while the card was open" and "Nothing was changed", and the saved workflow has `milestones` ["One x", "Two x"] and TASK-1.4 waits on nothing. Reset `setAnswer(() => true)` afterwards. Before the fix the reply says the user approved, and the saved names are ["One", "Two renamed"]. A spike of exactly this in a scratch copy of the head showed both outcomes.

- [x] R1.2 (finding 2, accepted under rule 2) A name is put into the card's Markdown unescaped, at the start of a list item. Trigger: the lead names a milestone `[x] Release checks`. Invariant: the card shows the name the user approves, as the board shows it. Consequence: the card shows a checked box and hides `[x]`. A name such as `2. Next` would render a nested list. Fix: escape the name.
  - `apps/desktop/electron/workflows/workflow-runtime.ts`: above `cardMessage`, add `const markdownLiteral = (text: string) => text.replace(/[!-/:-@[-\`{-~]/g, "\\$&");` with the comment `/** Backslash-escapes every ASCII punctuation mark, so Markdown shows the text as typed. */`. In the `Milestones:` lines, write `${markdownLiteral(milestones[index]!)}` instead of `${milestones[index]}`. Do not change the title lines.
  - Test: new test "milestone names show as literal text on the card" in `apps/desktop/tests/unit/workflow-plan.spec.ts`. Load `react-markdown`, `remark-gfm` and `react-dom/server` with `jiti` in a `test.beforeAll`, as `apps/desktop/tests/unit/mermaid-fences.spec.ts` does. Use `changeSetup()` with the nodes TASK-1.1 merged, TASK-1.2 waiting and TASK-1.3 waiting on TASK-1.2, and call `run({ milestones: ["[x] Release checks", "2. *Next* <b>"] })`. Render the first card's message with `renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins: [remarkGfm] }, message))`. Assert the HTML contains `<li>[x] Release checks: TASK-1.1, TASK-1.2</li>` and `<li>2. *Next* &lt;b&gt;: TASK-1.3</li>`, and does not contain `<input`. Before the fix it renders a checkbox. A spike in the scratch copy rendered exactly these two items after the fix.

- [x] R1.3 (finding 3, accepted under rule 3) Call 4 of "milestone names in plan changes" sends no `milestones`, but the scenario says it sends `["Base", "Features"]`. So an explicit list with the wrong count is never tested. In that test, change `run({ edges })` to `run({ edges, milestones: ["Base", "Features"] })`. Change the asserted text from "give milestones again" to "one name per step" for this call, and keep the "Step 3: TASK-1.4" assertion. The no-names case stays covered by call 3.

- [x] R1.4 (finding 4, accepted under rule 3) The test never checks the card of call 5, which regroups the steps with new names. The review bar covers the card text for plan changes, and the requirement says the card lists the names the change saves. After call 5 in the same test, assert that the last card's message contains "1. Base: TASK-1.1, TASK-1.2", "2. Core: TASK-1.3" and "3. Extras: TASK-1.4".

- [x] R1.5 Run the change's `Verified by` commands for `workflow-plan.spec.ts` and `workflow-order.spec.ts`, the new test from R1.2, `tests/unit/runtime-bridges.spec.ts`, and the desktop typecheck. Commit the code and this section together, then push.

## Review fix round 2

No scenario text and no `Verified by` command changes in this round.

- [x] R2.1 (finding: a count-as-done card is saved on a regrouped plan, accepted under rule 1, reproduced by the reviewer) The round 1 guard compares steps only when the change gives new names. Every update card also shows steps, statuses, dependencies and names. So any card can be saved on a plan that differs from what it showed, for example after a regrouping or a rename approved on another card. Fix for the whole class: every change carries a fingerprint of the plan its card showed, and saving refuses when the plan it would save has another fingerprint. This replaces the round 1 `milestoneSteps` guard.
  - `apps/desktop/contracts/workflow-order.ts`: below `stepIds`, add:
    ```ts
    /** Everything a plan card shows that a change can alter: steps, statuses, dependencies and names. */
    export function planShape(nodes: Nodes, milestones: readonly string[] | undefined): string {
      return JSON.stringify({
        steps: stepIds(nodes),
        nodes: nodes.map((node) => [node.taskId, node.status, node.waitsOn]),
        milestones: milestones ?? null,
      });
    }
    ```
  - `apps/desktop/contracts/workflows.ts`: in `PlanChange`, delete `milestoneSteps` and its comment. Add the required field `readonly shown: string;` with the comment `/** \`planShape\` of the plan the card showed; saving refuses when the plan to save differs. */`. Change the `change` parameter of `changePlan` to `change: Omit<PlanChange, "shown">`.
  - `apps/desktop/electron/workflows/workflow-runtime.ts` (`update_epic_plan`): import `planShape` instead of `stepIds`. Rename the object built from `satisfied`, `drop`, `seen`, `add` and `edges` to `const plan: Omit<PlanChange, "shown">`, and pass `plan` to `changePlan`. Delete the `Object.assign(change, ...)` line. After the `nextMilestones` refusal, build:
    ```ts
    const change: PlanChange = {
      ...plan,
      ...(input.milestones !== undefined && next.milestones ? { milestones: next.milestones } : {}),
      shown: planShape(nodes, next.milestones),
    };
    ```
    Keep passing `change` to `deps.changeWorkflow` and `nodes` and `next.milestones` to `cardMessage`.
  - `apps/desktop/electron/workflows/app-store-workflows.ts` (`changeWorkflow`): import `planShape` instead of `stepIds`. Replace the `change.milestones && ... milestoneSteps` block with: if `planShape(nodes, next.milestones) !== change.shown`, return `Promise.resolve({ saved: false, reason: "The plan changed while the card was open." })`. It stays after the `nextMilestones` refusal.
  - `apps/desktop/tests/unit/workflow-plan.spec.ts`:
    - Import `planShape` from `../../contracts/workflow-order`, and `changePlan` and the type `PlanChange` from `../../contracts/workflows`.
    - In "milestone names in plan changes", the last direct call (`drop` TASK-1.4) gets `shown: ""`. `nextMilestones` refuses it first, so the reason still contains "give milestones again".
    - In the round 1 stale-rename block, the inner `owner.changeWorkflow` call drops `milestoneSteps` and gets `shown: planShape(changePlan(saved().nodes, { satisfied: [], drop: [], seen: current, edges: [{ task: "TASK-1.3", waitsOn: "TASK-1.2" }] }) as WorkflowNode[], ["One x", "Two x"])`. The expected reply text becomes "The plan changed while the card was open".
    - Regression test, added at the end of "milestone names in plan changes" so the scenario's command runs it. For each of two changes saved while the card is open: set `state.workflows` to one TASK-1 workflow with `milestones: ["One", "Two"]` and the nodes TASK-1.1 merged, TASK-1.2 failed, TASK-1.3 waiting on TASK-1.2 and TASK-1.4 waiting on TASK-1.2 (ordinal = last digit). With `setAnswer`, save the change directly through `owner.changeWorkflow`, with `seen` from the saved statuses and `shown` = `planShape(changePlan(<saved nodes>, <change>) as WorkflowNode[], <its names>)`. Assert that it returns `{ saved: true }`, then return true. Call `run({ satisfied: ["TASK-1.2"] })`. The two changes are: (a) the edges "TASK-1.3 waits on TASK-1.2" only, with `milestones` ["One x", "Two x"]; (b) only `milestones` ["A", "B"]. After each, assert the reply contains "The plan changed while the card was open" and "Nothing was changed", TASK-1.2 is still failed, and the saved names are ["One x", "Two x"] for (a) and ["A", "B"] for (b). Reset `setAnswer(() => true)` afterwards. Before the fix, (a) and (b) both reply that the user approved, and TASK-1.2 becomes merged.
  - `apps/desktop/tests/unit/workflow-runner.spec.ts` ("an added subtask starts once its dependencies are merged"): build the change as `const plan: Omit<PlanChange, "shown"> = { ...the current fields... }`. Call `owner.changeWorkflow(ref("wf"), { ...plan, shown: planShape(changePlan(fake.host.workflows()[0]!.nodes, plan) as WorkflowNode[], undefined) })`. Import `changePlan` and the type `PlanChange` from `../../contracts/workflows`, and `planShape` from `../../contracts/workflow-order`.
  - A spike of exactly these code and test edits ran in a scratch copy of head 47db5ce6 (`/tmp/milestone-review2`; code diff in `/tmp/milestone-round2-code.diff`). Both new cases were refused. `workflow-plan`, `workflow-order`, `runtime-bridges` and `workflow-runner` unit specs passed (27 tests), and `tsc -p tsconfig.json` and `tsconfig.electron.json` were clean.

- [x] R2.2 Run the change's `Verified by` commands for `workflow-plan.spec.ts` and `workflow-order.spec.ts`, plus `tests/unit/workflow-runner.spec.ts`, `tests/unit/runtime-bridges.spec.ts` and `pnpm --dir apps/desktop typecheck`. Commit the code and this section together, then push.
