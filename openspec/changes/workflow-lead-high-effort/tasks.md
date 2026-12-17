## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [ ] 0.2 Read `design.md` first. Decision 1 has the exact code. Use the test names from the specs as written.

## 1. The approved result is marked (desktop)

- [ ] 1.1 In `apps/desktop/tests/unit/workflow-plan.spec.ts`, add the test `only a stored plan marks its tool result as approved` from the scenario "Only a stored plan marks its result". Build the tool as the test `plans that are refused or declined store nothing` does, and read `result.details`. See it fail.
- [ ] 1.2 In `apps/desktop/electron/workflows/workflow-runtime.ts`, `createProposeEpicPlanTool`: make the last reply (after `deps.approve` returned true) return `details: { workflowApproved: true }`. Leave `reply()` and every other reply as they are. For example, spread the `reply(...)` result and set `details`.
- [ ] 1.3 Run the scenario's `Verified by` command and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts apps/desktop/tests/unit/runtime-bridges.spec.ts`. Commit and push.

## 2. The lead is raised to high (lifecycle plugin)

- [ ] 2.1 In `plugins/lifecycle/test/lifecycle-lead-model.test.ts`, add a `toolResult(details)` helper to `setup` that calls `handlers.get("tool_result")` with `{ type: "tool_result", toolName: "propose_epic_plan", toolCallId: "c", input: {}, content: [], details, isError: false }` and `ctx`. Add a `savedRole` option to `setup` (default unset) that pushes a saved `lifecycle-role` entry with that role, like `savedLead` does. Add the four tests of the requirement "A lead whose epic plan is approved runs at high effort", with the names in their `Verified by` lines. See them fail.
- [ ] 2.2 In `plugins/lifecycle/extensions/lifecycle.ts`, add the `propose_epic_plan` branch of design.md Decision 1 as the first branch of the `pi.on("tool_result", ...)` handler.
- [ ] 2.3 Run the four `Verified by` commands and the two of the modified requirement "A lead's model and effort are set once, only in the lifecycle". Commit and push.

## 3. Finish

- [ ] 3.1 In `plugins/lifecycle`, run `npm test`.
- [ ] 3.2 Run `openspec validate workflow-lead-high-effort --strict`. Commit and push.
