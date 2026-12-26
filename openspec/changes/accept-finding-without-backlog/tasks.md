## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the exact texts. Use them as written.
- [x] 0.3 Run `pnpm install --frozen-lockfile` once in the worktree if it has no `node_modules`.

## 1. Out-of-scope card (Decision 1)

- [x] 1.1 In `plugins/lifecycle/test/prompts.test.ts`, update the test "only threads that talk to the user get the out-of-scope instructions" to its scenario in `specs/role-instructions/spec.md` (Decision 10). See it fail.
- [x] 1.2 Replace `plugins/lifecycle/prompts/out-of-scope.md` with the text of Decision 1. Run the scenario's `Verified by` command.

## 2. Review NOTEs (Decisions 2 to 4)

- [x] 2.1 In `plugins/lifecycle/test/prompts.test.ts`, update the test "the lead keeps the backlog in step with the task" to its scenario in `specs/role-instructions/spec.md` (Decision 10). See it fail.
- [x] 2.2 Make the line changes of Decisions 2, 3 and 4 in `plugins/lifecycle/prompts/lead.md`, `plugins/lifecycle/prompts/lead-backlog.md` and `plugins/lifecycle/prompts/backlog.md`. Run the scenario's `Verified by` command.

## 3. Finish

- [x] 3.1 Run the plugin's tests: `pnpm --dir plugins/lifecycle test`. Fix any other test that pinned the old texts, without changing what it checks otherwise.

## 4. Fix it in current scope (Decisions 1, 2, 7, 8, 9)

- [x] 4.1 Commit the restored change folder `openspec/changes/accept-finding-without-backlog/`, the removal of `openspec/changes/archive/2026-12-26-accept-finding-without-backlog/`, and `openspec/specs/role-instructions/spec.md` reset to its `origin/jk` text, together with the first scenario of this section that passes.
- [x] 4.2 In `plugins/lifecycle/test/prompts.test.ts`, update "only threads that talk to the user get the out-of-scope instructions" and "the lead keeps the backlog in step with the task" to their scenarios, and add the test "the lead brings a finding picked for the current scope into the contract" from its scenario (Decision 10). See all three fail.
- [x] 4.3 Apply Decision 1 to `plugins/lifecycle/prompts/out-of-scope.md` (first paragraph, options line, new "Fix it in current scope" line), and Decision 9 to `plugins/lifecycle/prompts/out-of-scope-no-backlog.md`.
- [x] 4.4 Apply Decision 2 (Review NOTE line) and Decision 7 (new section) to `plugins/lifecycle/prompts/lead.md`, and Decision 8 to `plugins/lifecycle/prompts/designer.md`.
- [x] 4.5 Run the three `Verified by` commands and `pnpm --dir plugins/lifecycle test`.
- [ ] 4.6 At the end of review, archive again with `openspec archive accept-finding-without-backlog -y`.
