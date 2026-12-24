## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [ ] 0.2 Read `design.md` first. It has the field names, the order of the branches in `agent_settled` and the exact message text. Use them as written.

## 1. Readiness (Decision 1)

- [ ] 1.1 In `plugins/lifecycle/test/merge-ready.test.ts`, extend "pull request readiness" with the CLEAN (ready) and BEHIND (not ready) cases, and "merge readiness is refreshed only in monitor" with the check that the `--json` field list contains `mergeStateStatus`. See both fail.
- [ ] 1.2 In `plugins/lifecycle/src/merge-ready.ts`, add `mergeStateStatus` to the type read by `isMergeReady` and return false when it is `"BEHIND"`. Add `mergeStateStatus` to the `--json` list in `refreshMergeReady`. Update the doc comment of `isMergeReady`. Run both `Verified by` commands.

## 2. The approval stands (Decisions 2 and 3)

- [ ] 2.1 In `plugins/lifecycle/test/lifecycle-merge-card.test.ts`, write "a merge approval stands: no second card, and one automatic merge message each time the pull request is ready again" from its scenario. The fake `gh` must be switchable between outputs during one test, and `prJson` needs a way to add `mergeStateStatus`. Rewrite "the merge options record the approval, not yet removes it, and a note reaches the lead" to use three worktrees as its scenario says. See the new test fail.
- [ ] 2.2 In `plugins/lifecycle/extensions/lifecycle.ts`, `agent_settled` handler: add the branch for `latest.mergeApproval?.pr === number` before the `offerMerge` branch, as Decision 2 says. It writes `autoMergeSent: number` and sends the message with the exact text in Decision 2. It needs no UI.
- [ ] 2.3 In `offerMerge`, on "Merge and archive" or "Merge, keep open", write `autoMergeSent: number` together with `mergeApproval` (Decision 3). Leave "Not yet" as it is.
- [ ] 2.4 Run the `Verified by` commands of every scenario in `specs/task-stages/spec.md` and `specs/epic-workflow/spec.md`, the whole `plugins/lifecycle/test/lifecycle-merge-card.test.ts` and `plugins/lifecycle/test/lifecycle-done-approval.test.ts`.

## 3. Lead instructions (Decision 5)

- [ ] 3.1 In `plugins/lifecycle/test/prompts.test.ts`, write "the lead keeps a merge approval until merged and fixes blockers before merging" from its scenario in `specs/role-instructions/spec.md`. Read the Merge section with the existing `section(read("lead.md"), "Merge")` helper. See it fail.
- [ ] 3.2 Edit the Merge section of `plugins/lifecycle/prompts/lead.md` as Decision 5 says. Keep the existing sentences that the other prompt tests match ("`merge-approved` message is the user telling you to merge", "do not ask in prose whether to merge", "Typing \"merge\" still counts", "merge only when the user says so", the `stop_child_thread` step before `gh pr merge`). Run the whole `plugins/lifecycle/test/prompts.test.ts`.

## 4. Finish

- [ ] 4.1 Run the baseline checks in `docs/ci-baseline.md` that cover `plugins/lifecycle`, and the app scenario `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/merge-card.spec.ts`.
