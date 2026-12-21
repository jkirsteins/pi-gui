## 1. Outcome mirrored once

- [x] 1.1 In `apps/desktop/tests/unit/workflow-questions.spec.ts`, add the test "a lead question's outcome is recorded once". Build the host like the test "a lead question still pending after its outcome is not recorded again": one workflow "wf-1" with lead "L1", one pending confirm dialog "first", and an `appendQuestionRecord` stub that pushes `[to.sessionId, write.requestId, "outcome" in write ? write.outcome.type : "asked"]`. Call `mirrorLeadQuestions()`, then `mirrorLeadOutcome("first", { type: "closed" })` three times (await each). Expect writes to equal `[["wf-1","first","asked"],["wf-1","first","closed"]]`. Run it and see it fail on current code (four writes).
- [x] 1.2 In `apps/desktop/electron/workflows/app-store-workflows.ts`, add `const outcomeMirrored = new Set<string>();` next to `mirrored`. In `mirrorLeadOutcome`, return `Promise.resolve()` when `mirrored.get(requestId)` is undefined or `outcomeMirrored.has(requestId)`. Otherwise call `outcomeMirrored.add(requestId)` and then return `mirror(thread, { requestId, outcome })`. Do not remove the id on failure. Do not change `mirrored` or `mirrorLeadQuestions`.
- [x] 1.3 Run both scenario checks and the whole file `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts`. All pass. Commit with the change folder and push.

## Review fix round 1

- [x] R1.1 Rule 3 (both findings: the test passes with one owner-wide flag instead of the per-id set, and it passes when the set is updated only after the write). Scenario 1 is reworded in `specs/epic-workflow/spec.md` to cover two questions and calls made without waiting. Its `Verified by` command and test name stay the same. In `apps/desktop/tests/unit/workflow-questions.spec.ts`, change only the test "a lead question's outcome is recorded once":
  - Set `held` to two confirm dialogs: `{ kind: "confirm", requestId: "first", title: "First", message: "m" }` and `{ kind: "confirm", requestId: "second", title: "Second", message: "m" }`.
  - After `await owner.mirrorLeadQuestions();`, replace the three awaited calls with:
    `await Promise.all([owner.mirrorLeadOutcome("first", { type: "closed" }), owner.mirrorLeadOutcome("first", { type: "closed" }), owner.mirrorLeadOutcome("first", { type: "closed" })]);`
    then `await owner.mirrorLeadOutcome("second", { type: "closed" });`.
  - Expect `writes` to equal `[["wf-1","first","asked"],["wf-1","second","asked"],["wf-1","first","closed"],["wf-1","second","closed"]]`.
  - Why it fails on each mutant: with one owner-wide boolean, the "second" closed write is missing. With `outcomeMirrored.add` moved after the write resolves, all three concurrent "first" calls pass the `has` check before any write ends, so "first" closed appears three times.
  - Prove it: in a scratch copy of `app-store-workflows.ts`, apply each mutant and see the test fail. Restore the real code and see it pass. Do not change `app-store-workflows.ts`.
  - Leave the test "a lead question still pending after its outcome is not recorded again" unchanged.
  - Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts`. All tests pass. Commit the test together with the spec edit in `openspec/changes/fix-question-outcome-mirror-loop/specs/epic-workflow/spec.md` and this tasks.md, then push.
