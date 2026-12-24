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

## Review fix round 1

- [x] R1.1 (Finding 1, accepted, blocking rule 1: the reviewer's scratch test fails. Two lead sessions of one worktree can each hold an open card for PR #21. The second Merge answer sends a second `merge-approved` message and overwrites the archive choice. This breaks the requirement "A merge approval stands until the pull request is merged": at most one message per ready episode, counting the card's own.)
  - Test first. In `plugins/lifecycle/test/lifecycle-done-approval.test.ts`, add the test `a second open merge card for an approved pull request sends nothing and keeps the first choice`.
    - Use `setUp()` and `t.secondLead()` as the test "a merge approval revoked while set_stage runs is not used" does: `other.fire("agent_settled")`, then `t.fire("agent_settled")`, so `t.selects.length === 2`.
    - Answer `t.selects[1]` with "Merge and archive" and `tick()`. Then answer `t.selects[0]` with "Merge, keep open" and the note "bump the version", and `tick()`.
    - Assert: exactly one sent message has custom type `merge-approved`. `readState(t.wt)?.mergeApproval` deep-equals `{ pr: 21, archive: true }`. `readState(t.wt)?.autoMergeSent === 21`.
    - It fails before the fix: today the second answer sends a second message and writes `archive: false`.
  - Fix in `plugins/lifecycle/extensions/lifecycle.ts`, `offerMerge`, in the `.then` branch for "Merge and archive" / "Merge, keep open". After `const latest = root ? readState(root) : undefined;`, add `if (latest?.mergeApproval?.pr === number) return;`. That line goes before the `writeState` and the `pi.sendMessage`. The branch then neither writes state nor sends a message, and the note is dropped. An approval for that pull request already stands, and its merge turn is already running or follows from the standing-approval path.
  - Do not change the "Not yet" branch. The test "a merge approval revoked while set_stage runs is not used" depends on a second card's "Not yet" removing the approval.
  - Run the new test, the whole `plugins/lifecycle/test/lifecycle-done-approval.test.ts`, and the whole `plugins/lifecycle/test/lifecycle-merge-card.test.ts`.
- [x] R1.2 (Finding 2, accepted, blocking rule 3: the review bar covers "the fix-then-merge rule". The reviewer's mutation "Stop without asking the user again; do not merge after these fixes." passed the check, because the check matches only the fragment "without asking the user again".)
  - In `plugins/lifecycle/test/prompts.test.ts`, test `the lead keeps a merge approval until merged and fixes blockers before merging`: in the phrase list, replace `"without asking the user again"` with `"wait for its report and for CI, then merge without asking the user again"`. Also add the phrase `"send the PR Babysitter to merge the base branch in and fix it"` and remove the shorter `"merge the base branch in"`.
  - Both sentences already appear in step 2 of the Merge section of `plugins/lifecycle/prompts/lead.md`. Do not change `lead.md`.
  - Prove it: in a scratch copy of `lead.md` outside the worktree, or by a temporary local edit that you revert before committing, apply the reviewer's mutation. Run the scenario command and see it exit 1. Restore the file and see it exit 0.

No finding was refuted. The contract does not change: no scenario text and no `Verified by` command changes. R1.1 adds a regression test. R1.2 makes an existing check stricter.
