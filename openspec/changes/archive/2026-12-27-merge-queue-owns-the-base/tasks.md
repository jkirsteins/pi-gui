# The merge queue owns the base branch - implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The merge queue is the only place a branch is brought up to date with its base; approved merges join the queue early; an update runs no local checks.

**Architecture:** The readiness rule in the lifecycle plugin stops reading `mergeable`, which also changes what the queue owner calls green. The plugin's monitor settle joins an approved merge on "open and not a draft". The rest is instruction text: the queue's update message, the babysitter's and the lead's prompts.

**Tech Stack:** TypeScript (lifecycle plugin, Electron main), node:test for the plugin, Playwright unit tests for the desktop, OpenSpec.

**Spec:** `openspec/changes/merge-queue-owns-the-base/design.md`

## Global Constraints

- Work on the branch `jk` in the primary checkout. Do not create a branch.
- Plugin tests: `cd plugins/lifecycle && node --test "test/<file>"` for one file, `pnpm test` for all.
- Desktop unit tests: `node_modules/.bin/playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/<spec>`.
- Lint: `node node_modules/eslint/bin/eslint.js --max-warnings 0 <desktop files>`; format: `node node_modules/prettier/bin/prettier.cjs --check <files>`.
- Specs: `npx -y @fission-ai/openspec@2.3.0 validate --all --no-interactive`.
- Commit after each task. End commit messages with the session's attribution lines. Do not push.

## Review Focus

1. A draft pull request with an approved merge must not join. Test in Task 2.
2. A lead-decided merge with an open blocking review finding must not join, also now that checks are not needed. Test in Task 2.
3. A conflicting task that waits behind a head must keep its place and get no update message until it is the head. Test in Task 3.
4. A pull request with a failed check must still be not ready, conflicts or not. Test in Task 1.
5. The update message must still forbid a rebase and a force-push. Test in Task 3.

---

### Task 1: Readiness ignores conflicts

**Files:**
- Modify: `plugins/lifecycle/src/merge-ready.ts` (`isMergeReady`, its comment)
- Test: `plugins/lifecycle/test/merge-ready.test.ts`

**Interfaces:**
- Produces: `isMergeReady(json)` true for an open, non-draft pull request whose checks all passed, whatever `mergeable` says.

- [x] **Step 1: Change the readiness test.** Ready: open, not a draft, `mergeable` CONFLICTING, every check passed; the same with `mergeable` UNKNOWN; the same with no `mergeable` key. Not ready: a draft; CLOSED; MERGED; CONFLICTING with one failed check; MERGEABLE with one check in progress.
- [x] **Step 2: Run the file and see the new ready cases fail.**
- [x] **Step 3: Remove the `mergeable` condition** from `isMergeReady` and reword its comment: a conflict with the base is the merge queue's to fix.
- [x] **Step 4: Run the file, then `pnpm test` in `plugins/lifecycle`.** Change every other plugin test that expected a conflicting pull request to be not ready, each to the new rule. Expected: all pass.
- [x] **Step 5: Commit** ("A pull request that conflicts with its base still counts as ready").

### Task 2: An approved merge joins the queue early

**Files:**
- Modify: `plugins/lifecycle/src/merge-ready.ts` (`MergeReadiness`, `refreshMergeReady`), `plugins/lifecycle/extensions/lifecycle.ts` (`settleMonitor`, `leadMergeSafe`)
- Test: `plugins/lifecycle/test/lead-decisions.test.ts`, `plugins/lifecycle/test/lifecycle-merge-queue.test.ts`

**Interfaces:**
- Produces: `MergeReadiness.open: boolean` (the pull request is OPEN and not a draft; false outside monitor and when `gh` failed).

- [x] **Step 1: Write the failing tests.**
  - `lead-decisions.test.ts`, replacing "on Lead decides for merge a safe pull request is merged without the merge card" with "on Lead decides for merge an open pull request joins the merge queue before its checks pass": with Merge on "lead", a fake `gh` that reports PR #21 open, not a draft, with one check in progress and `mergeable` CONFLICTING, and no open blocking finding, the settle emits one merge queue join for PR #21, shows no merge card, and posts one decision entry whose text contains "Approved PR #21 for merge by the lead's decision" and "only when every check passed on a commit that holds the latest base". A second settle emits no second join. With the pull request a draft: no join, no entry. With an open blocking finding: no join, no entry.
  - `lifecycle-merge-queue.test.ts`: a lead with the workflow-lead flag and a fake `gh` that reports PR #21 open, not a draft, with one check in progress emits one join with origin "workflow"; a draft emits none.
  - Keep the user path as it is: with Merge on "ask" and a check in progress there is no merge card and no join.
- [x] **Step 2: Run both files and see the new tests fail.**
- [x] **Step 3: Implement.** `refreshMergeReady` returns `open`. In `settleMonitor` the two early-join branches test `open`, the merge card branch still tests `ready`. The decision entry uses the texts of design decision 3.
- [x] **Step 4: Run `pnpm test` in `plugins/lifecycle`.** Expected: all pass.
- [x] **Step 5: Commit** ("An approved merge joins the merge queue before its checks pass").

### Task 3: The queue updates a conflicting head and asks for no local checks

**Files:**
- Modify: `apps/desktop/electron/merge-queue/merge-queue-owner.ts` (`updateMessage`)
- Test: `apps/desktop/tests/unit/merge-queue.spec.ts`

- [x] **Step 1: Write the failing tests** with the file's fake host and fake `gh`:
  - "a head that conflicts with its base is updated at the head": A (PR #21) is alone in its lane, open, not a draft, every check passed, `mergeable` CONFLICTING, and its branch lacks the base tip. After one pass A is the head at step updating and its lead got exactly one message that contains "at the head of the merge queue", "merge origin/jk into the branch", "never rebase, never force-push" and "Run no local checks: CI on the pushed commit is the check."
  - "a conflicting task behind the head keeps its place and is not asked to update": B (conflicting, checks passed) waits behind head A; after a pass B is waiting at position 2 of 2 with "Waiting for its turn" and its lead got no message; after A is MERGED and a pass runs, B is the head at updating and got the update message.
- [x] **Step 2: Run them and see them fail** (the first on the message text; if the conflicting head is not picked, also on the step).
- [x] **Step 3: Add the sentence** to `updateMessage`.
- [x] **Step 4: Run `merge-queue.spec.ts` whole. Expected: all pass. Lint, typecheck, commit** ("The merge queue's update asks for no local checks").

### Task 4: Babysitter and lead instructions

**Files:**
- Modify: `plugins/lifecycle/prompts/babysitter.md` (step 3, step 6, the rule after a push), `plugins/lifecycle/prompts/lead.md` (Merge section)
- Test: `plugins/lifecycle/test/prompts.test.ts`

- [x] **Step 1: Change the prompt tests.** "the babysitter updates the branch only for conflicts or when the lead asks" becomes "the babysitter merges the base only for the merge queue's update, with no local checks": the Branch step matches /Only when the lead passes on the merge queue's update/, /resolve the conflicts and push/, /Run no local checks/, /Never merge the base branch in at any other time, also not for conflicts/ and /Never rebase, never force-push/, and does not match /If there are conflicts, or the lead asks/. The Ready step does not contain "no conflicts". The rule after a push contains "except the merge queue's update". In the lead's Merge section: the update bullet matches /with no local checks: CI on the pushed commit is the check/, and the section matches /A conflict with the base branch is fixed only on the merge queue's update message/.
- [x] **Step 2: Run the file and see them fail.**
- [x] **Step 3: Edit the two prompts** as design decisions 7 and 8 say.
- [x] **Step 4: Run `pnpm test` in `plugins/lifecycle`. Expected: all pass. Commit** ("Only the merge queue's update merges the base, with no local checks").

### Task 5: Specs

**Files:**
- Create: `openspec/changes/merge-queue-owns-the-base/specs/{task-stages,merge-queue,lead-decisions,epic-workflow,role-instructions}/spec.md`

- [x] **Step 1: Write the delta files** (`## MODIFIED Requirements`, full requirement text each): `task-stages` readiness rule and its scenario; `merge-queue` "The head is told to update, then to merge only the tested commit" (message text, plus the two scenarios of Task 3); `lead-decisions` "On Lead decides for Merge ..." (renamed scenario of Task 2); `epic-workflow` "A workflow lead's safe pull request is merged without a card" (joins when open and not a draft); `role-instructions` the babysitter's Branch scenario. Each scenario's `Verified by` names the test of Tasks 1 to 4.
- [x] **Step 2: Validate, archive** (`npx -y @fission-ai/openspec@2.3.0 archive merge-queue-owns-the-base --yes`), validate again, check `git diff --stat openspec/specs` names only those five files.
- [x] **Step 3: Commit** ("Specs: the merge queue owns the base branch").

### Task 6: Final checks

- [x] **Step 1: Run** the whole desktop unit suite and `pnpm test` in `plugins/lifecycle`. Expected: all pass.
- [x] **Step 2: Run on the real Electron surface** `node apps/desktop/scripts/run-core-spec.mjs merge-queue.spec.ts` and `merge-card.spec.ts` after `pnpm --dir apps/desktop run build`. Expected: all pass, apart from tests that also fail before Task 1 (check and name each).
- [x] **Step 3: Report** what changed and each check's result.
