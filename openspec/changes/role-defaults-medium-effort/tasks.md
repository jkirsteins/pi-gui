## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the exact table, prompt text and test names. Use them as written.

## 1. Role table (Decision 1, 4)

- [x] 1.1 In `plugins/lifecycle/test/roles.test.ts`, delete and add tests as in Decision 4. Run the two new tests and see them fail.
- [x] 1.2 Change `plugins/lifecycle/roles.json` as in Decision 1.
- [x] 1.3 In `plugins/lifecycle/test/role-guard.test.ts`, change the three designer briefs from `Effort: high` to `Effort: medium`.
- [x] 1.4 Run the `Verified by` commands of "The designer and the lead default to Opus at medium" and "The babysitter runs on Sonnet and the other roles keep their models". Run `node --test test/roles.test.ts test/role-guard.test.ts` in `plugins/lifecycle`. Commit and push.

## 2. Reason rule for a designer (Decision 2)

- [x] 2.1 In `plugins/lifecycle/test/assign.test.ts`, add `a designer brief at high needs a Reason line and a designer at medium does not` from its scenario.
- [x] 2.2 Run its `Verified by` command and `node --test test/assign.test.ts` in `plugins/lifecycle`. Commit and push.

## 3. Lead guidance (Decision 3)

- [x] 3.1 In `plugins/lifecycle/test/prompts.test.ts`, add `the lead starts designers at medium and raises them to high only with a reason` as in Decision 3. See it fail.
- [x] 3.2 Change the Design section of `plugins/lifecycle/prompts/lead.md` as in Decision 3.
- [x] 3.3 Run its `Verified by` command. Commit and push.

## 4. Finish

- [x] 4.1 In `plugins/lifecycle`, run `npm test` (`node --test "test/**/*.test.ts"`). Fix any other test that hard-codes the old designer, lead or babysitter defaults.
- [x] 4.2 Run `openspec validate role-defaults-medium-effort --strict`. Commit and push.
