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
