## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. Decision 1 has the exact code. Use the test names from the specs as written.

## 1. The approved result is marked (desktop)

- [x] 1.1 In `apps/desktop/tests/unit/workflow-plan.spec.ts`, add the test `only a stored plan marks its tool result as approved` from the scenario "Only a stored plan marks its result". Build the tool as the test `plans that are refused or declined store nothing` does, and read `result.details`. See it fail.
- [x] 1.2 In `apps/desktop/electron/workflows/workflow-runtime.ts`, `createProposeEpicPlanTool`: make the last reply (after `deps.approve` returned true) return `details: { workflowApproved: true }`. Leave `reply()` and every other reply as they are. For example, spread the `reply(...)` result and set `details`.
- [x] 1.3 Run the scenario's `Verified by` command and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts apps/desktop/tests/unit/runtime-bridges.spec.ts`. Commit and push.

## 2. The lead is raised to high (lifecycle plugin)

- [x] 2.1 In `plugins/lifecycle/test/lifecycle-lead-model.test.ts`, add a `toolResult(details)` helper to `setup` that calls `handlers.get("tool_result")` with `{ type: "tool_result", toolName: "propose_epic_plan", toolCallId: "c", input: {}, content: [], details, isError: false }` and `ctx`. Add a `savedRole` option to `setup` (default unset) that pushes a saved `lifecycle-role` entry with that role, like `savedLead` does. Add the four tests of the requirement "A lead whose epic plan is approved runs at high effort", with the names in their `Verified by` lines. See them fail.
- [x] 2.2 In `plugins/lifecycle/extensions/lifecycle.ts`, add the `propose_epic_plan` branch of design.md Decision 1 as the first branch of the `pi.on("tool_result", ...)` handler.
- [x] 2.3 Run the four `Verified by` commands and the two of the modified requirement "A lead's model and effort are set once, only in the lifecycle". Commit and push.

## 3. Finish

- [x] 3.1 In `plugins/lifecycle`, run `npm test`.
- [x] 3.2 Run `openspec validate workflow-lead-high-effort --strict`. Commit and push.

## Review fix round 1

- [x] R1.1 (Rule 3: the check missed an approved plan whose store fails.) In `apps/desktop/tests/unit/workflow-plan.spec.ts`, test `only a stored plan marks its tool result as approved`:
  - In the `approve` fake, add `if (caller.sessionId === "lost-race") return false;` as its first line, before `saved.push(caller)`.
  - In the `details` array, add `await run("lost-race", valid),` after the TASK-9 run. `confirmed` is still `true` there.
  - Make the `toEqual` list four `undefined` entries instead of three.
  - Why it fails before the fix: the test never reached the `!stored` reply, so a `workflowApproved: true` on that reply passed. The designer checked this in a scratch copy: with that mutation the new test fails, and against the current `workflow-runtime.ts` it passes. No product code changes.
- [x] R1.2 (Rule 3: the check missed a removed `place.active` guard.) In `plugins/lifecycle/test/lifecycle-lead-model.test.ts`, test `results without an approval and threads that are not the lead change no effort`: change `setup({ where: "primary" })` to `setup({ where: "primary", savedRole: "lead" })`. Keep the rest of the test.
  - Why it fails before the fix: the primary-checkout thread had no role, so the role check alone stopped it. The designer checked this in a scratch copy: with the `!place?.active ||` guard removed, the changed test fails (efforts `["high"]`), and against the current `lifecycle.ts` it passes. No product code changes.
- [x] R1.3 Commit the spec edits in `openspec/changes/workflow-lead-high-effort/specs/` with these test fixes. Run both scenarios' `Verified by` commands, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts`, and `npm test` in `plugins/lifecycle`. Push.

NOTE, not in this round: the later-effort check does not assert the raise to high before the user's change. It meets no blocking rule: the raise is proven by its own scenario, "An approved epic plan raises the lead to high".
