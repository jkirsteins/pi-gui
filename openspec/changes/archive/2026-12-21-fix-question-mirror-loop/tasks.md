## 0. Start

- [x] 0.1 Read `design.md` first. Use its names and signatures as written.
- [x] 0.2 Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. Tests first

- [x] 1.1 In `apps/desktop/tests/unit/workflow-questions.spec.ts`, write the test "two answered lead questions are each recorded once" from its scenario in `specs/epic-workflow/spec.md`. Follow design Decision 2 for the echoing fake host. See it fail.

## 2. Fix (design Decision 1)

- [x] 2.1 In `apps/desktop/electron/workflows/app-store-workflows.ts`, change `mirrored` to hold `{ thread, lead, outcome }`, set it in `mirrorLeadQuestions`, and give `mirrorLeadOutcome` the `source` parameter and both guards.
- [x] 2.2 In `apps/desktop/electron/application/app-store.ts` `handleSessionEvent`, pass `event.sessionRef` as the first argument of `mirrorLeadOutcome`.
- [x] 2.3 In the existing test "a lead question still pending after its outcome is not recorded again", call `owner.mirrorLeadOutcome(ref("L1"), "first", { type: "closed" })`.

## 3. Checks

- [x] 3.1 Run the `Verified by` command of `specs/epic-workflow/spec.md`.
- [x] 3.2 Run the whole file: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts`.
- [x] 3.3 Run `pnpm --dir apps/desktop exec tsc --noEmit -p .`.

## Review fix round 1

- [x] R1.1 (Rule 3: the check misses a failure the review bar covers) The test "two answered lead questions are each recorded once" in `apps/desktop/tests/unit/workflow-questions.spec.ts` does not log where each write goes. A mutant that writes the outcome to `source` (the lead) instead of `entry.thread` still passes. Fix only the test. In the fake `appendQuestionRecord`, start each logged string with the destination: `${to.sessionId} ${write.requestId} ${...}`. Change the final assertion to `expect(writes).toEqual(["wf-1 a asked", "wf-1 b asked", "wf-1 a closed", "wf-1 b closed"]);`. Leave the rest of the test as it is. Why it now fails on the mutant: the mutant logs "L1 a closed" and "L1 b closed". Checked in a scratch copy: the mutant exits 1, and the real code passes the whole file (4 passed). Run the scenario's `Verified by` command and then the whole file `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts`. Commit and push.
