## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [ ] 0.2 Read `design.md` first. It has the flag names, the function, its steps and the test fixture. Use them as written.

## 1. Lead model and effort in the plugin (Decisions 2, 4, 5, 6)

- [ ] 1.1 Write `plugins/lifecycle/test/lifecycle-lead-model.test.ts` with the seven tests named in the scenarios of "A lead runs on the role table's lead model and effort", using the fixture in Decision 6. Run them and see them fail.
- [ ] 1.2 In `plugins/lifecycle/extensions/lifecycle.ts`, add and register the two flags (Decision 2), add `applyLeadModel` and call it from the lead branch of `assignRole` (Decision 4). Replace the comment as written there.
- [ ] 1.3 Add the no-op `setModel`, `getThinkingLevel` and `setThinkingLevel` stubs to `plugins/lifecycle/test/support/harness.ts` and to any other fake `pi` the suite shows failing for this reason (Decision 6). Do not change what those tests assert.
- [ ] 1.4 Run the seven `Verified by` commands, then `node --test "test/**/*.test.ts"` in `plugins/lifecycle`. Commit and push.

## 2. Composer marks touched pickers (Decisions 2, 3)

- [ ] 2.1 Write `apps/desktop/tests/unit/picker-flags.spec.ts` with the test `only the pickers the user touched are marked`. Run it and see it fail.
- [ ] 2.2 Add `MODEL_PICKED_FLAG` and `EFFORT_PICKED_FLAG` to `apps/desktop/contracts/extension-flags.ts`, add `apps/desktop/src/features/threads/picker-flags.ts`, and change the start callback in `apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx` as in Decision 3.
- [ ] 2.3 Run the scenario's `Verified by` command and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/extension-flags.spec.ts apps/desktop/tests/unit/task-kind-choice.spec.ts`. Run the repository typecheck and lint from `docs/ci-baseline.md`. Commit and push.

## 3. Finish

- [ ] 3.1 Run `openspec validate lead-model-from-role-table --strict`. Commit and push.
