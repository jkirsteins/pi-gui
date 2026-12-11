# Tasks

## 1. Order logic

- [x] 1.1 Write `apps/desktop/tests/unit/workflow-order.spec.ts` with the test "step, blocker and relation logic" exactly as in the scenario of the same name, and see it fail because the module does not exist
- [x] 1.2 Add `apps/desktop/contracts/workflow-order.ts` with `workflowSteps`, `directBlockers`, `isQueued`, `sharedBlockers` and `relatedTasks` (design.md decision 1), and verify the test passes

## 2. Board

- [x] 2.1 In `apps/desktop/tests/core/epic-workflow.spec.ts`, add the `steps: true` option to `setup()` (design.md "End-to-end fixture"), and write the tests "board steps", "board summary and attention banner" and "board highlights related rows" as in their scenarios. Remove the TASK-1.1 "Done" check from "board statuses". Verify the new tests fail on the current board
- [x] 2.2 Rewrite the board in `apps/desktop/src/features/workflows/workflow-board.tsx`: replace `nodeStatusLabel` with `nodeState` (decision 2), add steps with the stepper, header hint and collapse (decisions 3 and 4), the summary and banner (decision 5), and related-row state (decision 6). Add the test ids and attributes from decisions 2, 4 and 5 (`workflow-status-icon` with `data-icon`, `workflow-status`, `workflow-step-marker`, `workflow-step-line` with `data-complete`, and `role=progressbar` with `aria-valuenow` and `aria-valuemax`). Keep the row click, `node.error`, the designs section and the existing test ids
- [x] 2.3 Update `apps/desktop/src/styles/workflows.css` with the stepper line, markers, progress bars, icons, spinner with `prefers-reduced-motion`, tinted needs-you and failed rows, banner, and relation styles, using only the tokens in decision 7. Keep `max-height: 45%` and `overflow-y: auto` on `.workflow-board`
- [x] 2.4 Verify every test in `apps/desktop/tests/core/epic-workflow.spec.ts` passes, and look at a screenshot of the "board steps" state to compare it with `/tmp/workflow-order-poc/shots/1-steps-variant.png`

## 3. Checks

- [x] 3.1 Run `openspec validate workflow-board-steps --strict` and `pnpm check`, and verify both pass

## Review fix round 1

Findings from the review of PR #71 at d7f56781. All seven are accepted. RF1.1, RF1.2, RF1.3 and RF1.4 add or change scenario text (listed at the end of this section). Build them only after the lead brings the new scenario text back from design.

- [x] RF1.1 (hover and focus clear each other) In `apps/desktop/src/features/workflows/workflow-board.tsx`, `WorkflowBoard`, replace `const [activeTask, setActiveTask] = useState<string | null>(null)` with two states: `const [hoveredTask, setHoveredTask] = useState<string | null>(null)` and `const [focusedTask, setFocusedTask] = useState<string | null>(null)`, and `const activeTask = hoveredTask ?? focusedTask`. On each row: `onMouseEnter={() => setHoveredTask(node.taskId)}`, `onMouseLeave={() => setHoveredTask(null)}`, `onFocus={() => setFocusedTask(node.taskId)}`, `onBlur={() => setFocusedTask(null)}`. Hover wins while both are set. Test: extend "board highlights related rows" in `apps/desktop/tests/core/epic-workflow.spec.ts` at its end (after the keyboard step of RF1.6, with TASK-1.5 focused): hover the TASK-1.3 row and expect TASK-1.3 `data-relation="self"`; hover the heading "Workflow: TASK-1"; expect `row("TASK-1.5")` to be focused (`toBeFocused`) and to have `data-relation="self"`, and TASK-1.4 and TASK-1.6 `other`. Before the fix the mouse leave sets the one shared state to null, so TASK-1.5 has no `data-relation` and the test fails.

- [x] RF1.2 (state leaks between workflows) In `WorkflowPane` in `workflow-board.tsx`, render `<WorkflowBoard key={workflow.id} ... />`. React then mounts a fresh board for each workflow, so step toggles and the highlight never carry over. Toggles still reset when the user leaves the board, as they do today. Test: new test "step toggles belong to one workflow" in `epic-workflow.spec.ts`. Use `setup({ steps: true })`. Start workflow A with `startWorkflowFromSurface` (RF1.7) and wait for its TASK-1.2 lead. Start workflow B the same way in a second thread (the tool refuses a second workflow only in the same thread). Click A's sidebar row (`[data-session-id="<A session>"]`), click A's Step 2 toggle, and expect it to have `aria-expanded="false"`. Click B's sidebar row, and wait until B is the selected session in `getDesktopState`. Expect B's Step 2 toggle to have `aria-expanded="true"`, and Step 1's to have `aria-expanded="false"`. Before the fix `WorkflowPane` keeps one `WorkflowBoard` instance, so B's Step 2 reads "false" and the test fails.

- [x] RF1.3 (invalid stored graph throws in render) In `apps/desktop/contracts/workflow-order.ts`, `workflowSteps`: add `const visiting = new Set<string>()`. In `depthOf`, add `node.taskId` to `visiting` before it looks at the dependencies, and delete it afterwards. Compute `const depths = node.waitsOn.flatMap((id) => { const dependency = byId.get(id); return dependency && !visiting.has(id) ? [depthOf(dependency)] : []; })`, and the depth as `depths.length === 0 ? 0 : 1 + Math.max(...depths)`. An unknown dependency, or one that closes a cycle, then adds nothing to the depth. No other function changes. `blockingDependencies` already treats an unknown ID as unmerged, so such a row reads "Waiting on <ID>" and `isQueued` is false. A cycle's rows wait on each other and are never "Ready - queued", so an invalid graph never looks runnable. `transitiveDependencies` already stops at seen IDs. Do not change the store: the scheduler never starts these subtasks, and rejecting the file would disable every workflow. Test: new test "invalid stored graphs do not throw" in `apps/desktop/tests/unit/workflow-order.spec.ts`. Nodes: TASK-1, ordinal 1, waits on TASK-9 (not a node), waiting; TASK-2, ordinal 2, waits on TASK-3, waiting; TASK-3, ordinal 3, waits on TASK-2, waiting. Expect `workflowSteps` to return the IDs [[TASK-1, TASK-3], [TASK-2]]; `directBlockers` to return [TASK-9] for TASK-1, [TASK-3] for TASK-2 and [TASK-2] for TASK-3; and `isQueued` to be false for all three. Before the fix `workflowSteps` throws a TypeError for TASK-9 (`byId.get` returns undefined) and a RangeError for the cycle.

- [x] RF1.4 (step hint overlaps rows) In `apps/desktop/src/styles/workflows.css`:
  - In `.workflow-board__step-toggle`, replace `height: 28px` with `min-height: 28px` and add `padding-block: 4px`.
  - In `.workflow-board__hint`, add `flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere;`.
  - In `.workflow-board__step-progress`, add `flex: none; white-space: nowrap;`.

  The header then grows with the wrapped hint, and every blocker ID stays visible. Test: extend "board steps" at its end. Set the board width with `w.getByTestId("workflow-board").evaluate((el) => { el.style.width = "260px"; })`. Expect Step 3's `.workflow-board__hint` to be visible. Read the bounding boxes of Step 3's toggle, its hint and Step 3's first row (TASK-1.3), and expect:
  - the hint's bottom to be at most the toggle's bottom;
  - the hint's top to be at least the toggle's top;
  - the toggle's bottom to be at most the TASK-1.3 row's top.

  Before the fix the toggle is 28 px high and the wrapped hint overflows it, so the first check fails.

- [x] RF1.5 (weak "board steps" checks) In "board steps" in `epic-workflow.spec.ts`:
  - Read each step's progress bar as `toggle(n).getByRole("progressbar")`, not `stepEl(w, n).getByRole("progressbar")`, and expect a count of 1.
  - In the row loop, add `await expect(rowStatus(w, id)).toBeVisible()` before the text check.
  - After expanding Step 1, replace the single global row-order check with one check per step: `stepEl(w, n).getByTestId("workflow-row")` has `data-task-id` values [TASK-1.1], [TASK-1.2, TASK-1.4], [TASK-1.3, TASK-1.6] and [TASK-1.5] for n = 1 to 4. Read them with `evaluateAll((els) => els.map((el) => el.getAttribute("data-task-id")))` and compare with `toEqual`.

  No product code changes. The reviewer's probes show each old check passes against a broken DOM. The new checks fail against those same probes.

- [x] RF1.6 (keyboard focus is programmatic) In "board highlights related rows", replace `await row(w, "TASK-1.5").focus()` with `await toggle(4).focus(); await w.keyboard.press("Tab"); await expect(row(w, "TASK-1.5")).toBeFocused();`, where `toggle(n)` is `stepEl(w, n).getByTestId("workflow-step-toggle")` (move that helper next to `stepEl` so both tests share it). Focusing the toggle does not toggle it. The TASK-1.5 row is the next focusable element after the Step 4 toggle. It has `aria-disabled`, not `disabled`, so it can take focus. With `tabIndex=-1` on the row, `toBeFocused` fails, which is the reviewer's probe.

- [x] RF1.7 (IPC thread creation in new tests) In `epic-workflow.spec.ts`, add `async function startWorkflowFromSurface(window: Page): Promise<SessionRef>`. It calls `startThreadFromSurface(window, { environment: "local", prompt: "Run TASK-1 as a workflow" })`. It then confirms the `[data-question-card]` card that contains "Run TASK-1 as a workflow?" through `extension-dialog-confirm`, and waits for `workflow-board` to be visible. It reads the selected session from `getDesktopState`, and returns the workflow whose `sessionId` equals it (`state.workflows.find`). In `setupSteps`, use it instead of `approveWorkflow`, and return the workflow ref with the setup. The scripted model already answers the "as a workflow" prompt with `propose_epic_plan`. In "board summary and attention banner", replace the return click on `.session-row` "Epic workflow" with a click on `[data-session-id="<workflow session id>"]`, because the thread now gets the auto title. Leave `approveWorkflow` and the five older tests that use it as they are, because this change does not touch them. Test: "board steps", "board summary and attention banner", "board highlights related rows" and "step toggles belong to one workflow" pass with no `createNamedThread` in their path.

- [x] RF1.8 Run every test in `apps/desktop/tests/core/epic-workflow.spec.ts` and `apps/desktop/tests/unit/workflow-order.spec.ts`, `openspec validate workflow-board-steps --strict` and `pnpm check`, and verify they pass.

Refuted findings: none.

Scenario text changes for the lead to take to design (the spec is not edited here):

- RF1.3: new scenario "Invalid stored graphs do not throw" under "The board groups subtasks into steps by dependency order".
- RF1.2: new scenario "Step toggles belong to one workflow" under the same requirement.
- RF1.4 and RF1.5: "Board steps" gets more THEN lines.
- RF1.1 and RF1.6: "Board highlights related rows" gets a new WHEN step and more THEN lines.

## Review fix round 2

Findings from the review of the round 1 fixes at cdb74ba8. Both are accepted. RF2.1 adds a new scenario, "Highlight clears when its row's step collapses" (wording below). Build it only after the lead brings that text back from design. RF2.2 changes only the test, because the scenario already says the hint is "inside its toggle".

- [x] RF2.1 (stale highlight after a row unmounts) A row that unmounts because its step auto-collapsed gets no React blur or mouse leave event, so `hoveredTask` and `focusedTask` keep its ID. Fix in `WorkflowBoard` in `apps/desktop/src/features/workflows/workflow-board.tsx`:
  - Add `const isExpanded = (step: readonly WorkflowNodeView[], number: number) => toggled.get(number) ?? !step.every((node) => node.status === "merged");` after `const steps = workflowSteps(nodes);`. Use it in the step loop in place of the inline `toggled.get(number) ?? !complete`.
  - Add `const shownTasks = new Set(steps.flatMap((step, index) => (isExpanded(step, index + 1) ? step.map((node) => node.taskId) : [])));`.
  - Replace `const activeTask = hoveredTask ?? focusedTask;` with `const activeTask = [hoveredTask, focusedTask].find((id) => id !== null && shownTasks.has(id)) ?? null;`. A row that is not rendered then never highlights, from the first render after it disappears.
  - Add `useEffect(() => { if (hoveredTask !== null && !shownTasks.has(hoveredTask)) setHoveredTask(null); if (focusedTask !== null && !shownTasks.has(focusedTask)) setFocusedTask(null); });` with no dependency array. This drops a stale ID, so it does not come back when the user expands the step again while the pointer is on the step header.

  Test: new test "highlight clears when its row's step collapses" in `apps/desktop/tests/core/epic-workflow.spec.ts`, with `test.setTimeout(240_000)`, using `setupSteps()`:
  1. `await stepToggle(w, 2).focus(); await w.keyboard.press("Tab");` then expect `row(w, "TASK-1.2")` to be focused. Hover it, and expect it to have `data-relation="self"`.
  2. Merge the leads one after another, because concurrency is 1 and `nextStarts` goes by ordinal: `finishLead(s, "TASK-1.2")`, `tickWorkflows(s.harness)`, poll until `leadOf(..., "TASK-1.3")` is set; `finishLead(s, "TASK-1.3")`, tick, poll until `leadOf(..., "TASK-1.4")` is set; `finishLead(s, "TASK-1.4")`, tick.
  3. Expect `stepToggle(w, 2)` to have `aria-expanded="false"` and `row(w, "TASK-1.2")` to have count 0. Hover the heading "Workflow: TASK-1". Expect `w.locator('[data-testid="workflow-row"][data-relation]')` to have count 0, and `workflow-board` not to have the attribute `data-highlighting`.
  4. Click `stepToggle(w, 2)`. Expect it to have `aria-expanded="true"` and `row(w, "TASK-1.2")` to have count 1. Expect the same `[data-relation]` locator to have count 0 again.

  Before the fix, step 3 fails, because the stale IDs keep `data-relation` on the remaining rows; this is the reviewer's probe. With only the `shownTasks` filter and no effect, step 4 fails, because the stale hovered ID highlights TASK-1.2 again.

- [x] RF2.2 (hint containment checks only Y) In "board steps" in `epic-workflow.spec.ts`, in the 260 px block:
  - Take the hint from the toggle: `const hint = toggle(3).locator(".workflow-board__hint")`. Expect it to be visible and `toHaveText("after TASK-1.2")`.
  - Also read `const boardBox = (await w.getByTestId("workflow-board").boundingBox())!`.
  - Keep the three Y checks, and add these X checks: `hintBox.x >= toggleBox.x`; `hintBox.x + hintBox.width <= toggleBox.x + toggleBox.width`; `toggleBox.x + toggleBox.width <= boardBox.x + boardBox.width`.

  No product code changes. The reviewer's probe moves the hint to x=356 while the toggle ends at x=228, so the second X check fails against it.

- [x] RF2.3 Run every test in `apps/desktop/tests/core/epic-workflow.spec.ts` and `apps/desktop/tests/unit/workflow-order.spec.ts`, `openspec validate workflow-board-steps --strict` and `pnpm check`, and verify they pass.

Refuted findings: none.

Scenario text change for the lead to take to design (the spec is not edited here): RF2.1 adds the scenario "Highlight clears when its row's step collapses" under "Hover or focus shows a subtask's related rows". RF2.2 changes no scenario text.
