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
- [x] 4.6 At the end of review, archive again with `openspec archive accept-finding-without-backlog -y`.

## Review fix round 1

- [x] R1.1 Finding 1 (rule 5: `plugins/lifecycle/prompts/always.md` rule 1, nothing is built outside an approved change). In review, a picked finding went to `amend_contract`, which runs only after the fix is built, so new scope was built before the user approved it. Fix: review goes back to design like build, pr and monitor. In `plugins/lifecycle/prompts/lead.md`, section `## Findings in scope`, replace the line that starts with "- In build, pr and monitor (Merge)," and the line that starts with "- In review, send the finding" with the two lines of design.md Decision 7 that start with "- In build, pr, review and monitor (Merge)," and "- If the change is already archived,". Leave the other lines of that section as they are. In `plugins/lifecycle/prompts/designer.md`, delete the line that starts with "- A finding the user picked for the current scope needs no blocking rule." (a picked finding now reaches the designer in design, not as a review finding).
- [x] R1.2 Finding 2 (rule 2: going back to design from monitor after `openspec archive` leaves no `openspec/changes/<name>/`, so `designToBuild` in `plugins/lifecycle/src/gates.ts` refuses and the task is stuck in design; the review gate also refuses a ready pull request). Fix: the "- If the change is already archived," line of R1.1 in `lead.md`, plus the designer line of design.md Decision 8 in `plugins/lifecycle/prompts/designer.md`, added right after the line that starts with "- After a switch to Spec,".
- [x] R1.3 Test: in `plugins/lifecycle/test/prompts.test.ts`, rewrite the test "the lead brings a finding picked for the current scope into the contract" to its changed scenario in `specs/role-instructions/spec.md`. Use `hasLines(section(read("lead.md"), "Findings in scope"), [...])` with the five lines of the scenario, `assert.ok(!section(read("lead.md"), "Findings in scope").includes("amend_contract"))`, `hasLines(read("designer.md"), [<the restore line>])` and `assert.ok(!read("designer.md").includes("A finding the user picked for the current scope"))`. Write the test first. It fails before R1.1 and R1.2, because the new lines are missing and the old `amend_contract` line is still there. Then make R1.1 and R1.2 and run `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead brings a finding picked for the current scope into the contract"` and `pnpm --dir plugins/lifecycle test`.
- [x] R1.4 NOTE 1, picked by the user for the current scope (no blocking rule needed): `plugins/lifecycle/prompts/backlog.md` line 3 says review notes never go into the current change, which conflicts with "Fix it in current scope". Fix: in `plugins/lifecycle/prompts/backlog.md`, replace the line that starts with "Ideas, follow-ups, review notes" with the line of design.md Decision 4. Test: in `plugins/lifecycle/test/prompts.test.ts`, test "the lead keeps the backlog in step with the task", replace the old `backlog.md` line in its expected lines with the new one, and add `assert.ok(!read("backlog.md").includes("never go into the current change"))`. It fails before the fix because the new line is missing. Run `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead keeps the backlog in step with the task"`.
- [x] R1.5 NOTE 2, picked by the user for the current scope (no blocking rule needed): the requirement text of "The lead keeps the backlog in step with the task" in this change's delta spec dropped archived duplicates and acting on what the user already said after a `closed` ending. Fix: the designer already restored both in the delta spec; no prompt or test change is needed, because `lead-backlog.md` and its test still keep both. Check with `openspec validate accept-finding-without-backlog --strict`.
- [x] R1.6 Commit the designer's edits to `openspec/changes/accept-finding-without-backlog/specs/role-instructions/spec.md`, `design.md` and this `tasks.md` together with the fix, and push.

## Review fix round 2

- [x] R2.1 Finding (rule 1: demonstrated defect). The restore line in `plugins/lifecycle/prompts/designer.md` resets every main spec the archive changed with `git show origin/<base>:<path>`. A main spec the archive created for a new capability is not on the base branch, so `git show` exits 128. If the file is left, the final archive keeps the old requirement next to the new one. Fix: in `plugins/lifecycle/prompts/designer.md`, replace the line that starts with "- If design is reopened after the change was archived," with the line of design.md Decision 8. It also deletes each main spec the archive created that the base branch does not have.
- [x] R2.2 Test: in `plugins/lifecycle/test/prompts.test.ts`, test "the lead brings a finding picked for the current scope into the contract", replace the expected designer.md restore line with the new line from scenario 3 in `specs/role-instructions/spec.md`. Write it first. It fails before R2.1 because designer.md still has the old line. Then make R2.1 and run `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead brings a finding picked for the current scope into the contract"` and `pnpm --dir plugins/lifecycle test`.
- [x] R2.3 Commit the designer's edits to `specs/role-instructions/spec.md`, `design.md`, `proposal.md` and this `tasks.md` together with the fix, and push.
