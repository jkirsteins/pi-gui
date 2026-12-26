## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [ ] 0.2 Read `design.md` first. It has the exact texts. Use them as written.
- [ ] 0.3 Run `pnpm install --frozen-lockfile` once in the worktree if it has no `node_modules`.

## 1. Out-of-scope card (Decision 1)

- [ ] 1.1 In `plugins/lifecycle/test/prompts.test.ts`, update the test "only threads that talk to the user get the out-of-scope instructions" to its scenario in `specs/role-instructions/spec.md` (Decision 7). See it fail.
- [ ] 1.2 Replace `plugins/lifecycle/prompts/out-of-scope.md` with the text of Decision 1. Run the scenario's `Verified by` command.

## 2. Review NOTEs (Decisions 2 to 4)

- [ ] 2.1 In `plugins/lifecycle/test/prompts.test.ts`, update the test "the lead keeps the backlog in step with the task" to its scenario in `specs/role-instructions/spec.md` (Decision 7). See it fail.
- [ ] 2.2 Make the line changes of Decisions 2, 3 and 4 in `plugins/lifecycle/prompts/lead.md`, `plugins/lifecycle/prompts/lead-backlog.md` and `plugins/lifecycle/prompts/backlog.md`. Run the scenario's `Verified by` command.

## 3. Finish

- [ ] 3.1 Run the plugin's tests: `pnpm --dir plugins/lifecycle test`. Fix any other test that pinned the old texts, without changing what it checks otherwise.
