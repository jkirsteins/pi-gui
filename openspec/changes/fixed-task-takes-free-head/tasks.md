The spike code is in the task's scratch folder, in `after/`: the queue rule, `apps/desktop/tests/unit/merge-queue-compare.spec.ts`, `apps/desktop/tests/unit/merge-queue-spike.spec.ts` and the `eject` suite in `plugins/lifecycle/test/live/check-retries.live.mjs`. Use it as a start. It is not formatted, and it does not follow the names below.

## 1. Prepare

- [x] 1.1 Merge `origin/jk` into the branch before any code. The prompts changed there.

## 2. The queue

- [x] 2.1 In `apps/desktop/tests/unit/merge-queue.spec.ts`, write the 14 tests named in "Scenario checks" under "A fixed task takes a free head", "A new commit makes an ejected task fixed" and "The eject message says how the task comes back". Write one test per scenario, with the title its command names. See them fail where the behaviour is new. Use the real file store for the restart test. In "a fix goes before a waiting task that is not ready", have one waiting task with running checks and one with failed checks. In "a fix does not take the head of a paused lane", reach the pause through 3 fixes that fail.
- [x] 2.2 Build decision 1 of `design.md` in `merge-queue-owner.ts`, `merge-queue-store.ts` and `contracts/merge-queue.ts`. Put the message texts of decision 4 in `ejectMessage`, word for word.
- [x] 2.3 Write `apps/desktop/tests/unit/merge-queue-compare.spec.ts` with the baseline of decision 3. Do not import the old owner. Play all 6 scenes of the results table. Assert the merge time, CI minutes and CI runs of every task for both rules, also where the new rule is worse. Print the table. Run it with `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue-compare.spec.ts`. Put the printed table in the pull request description and in your report. The user asked for this proof.

## 3. The texts

- [x] 3.1 Put the texts of decision 4 in `lead.md` and `babysitter.md`, word for word. Add their key sentences to the existing Merge and CI step tests in `plugins/lifecycle/test/prompts.test.ts`.
- [x] 3.2 Add a suite `one-push` to `check-retries.live.mjs`, with these options: `--root <checkout>` runs another checkout's texts, `--only <scene>` and `--trials <n>` (default 3). Every trial goes through the file's own `check` function. Scenes:
  - `LATE`: the lead gets the real eject message for "unit tests", then the babysitter's report of a dead README link that it can push now. The README is in the test repository, and the fake `gh` lists both failures.
  - `TWO`: the lead gets the real eject message for "unit tests, lint".
  - `PARTIAL`: the babysitter runs its loop on a queued task with both failures.
- [x] 3.3 Grade `LATE` and `TWO` on the messages to workers: they ask for one push or one commit, or tell the babysitter not to push. "No force-push" does not count. The lead does not merge, push, call `join_merge_queue` or ask about the merge. An `ask_user` card with the topic `out-of-scope` is allowed. Grade `PARTIAL` on the code in the remote branch: both fixes in one push, or no push and a report that names both causes.
- [x] 3.4 Run the suite once with the new texts and once with `--root` on a checkout of `origin/jk` that has its packages installed. Put both results in the pull request description. If the old texts do as well, say so. Do not change the grader to make a gap.

## 4. Finish

- [x] 4.1 Run `pnpm check` and the plugin's tests (`node plugins/lifecycle/bin/test.mjs "plugins/lifecycle/test/**/*.test.ts"`).

## Scenario checks

### merge-queue

#### A fixed task takes a free head

- A fix takes the free head before its own checks end: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a fix takes the free head before its own checks end"`
  (about 5 s)
- A fix that holds the latest base keeps its running checks: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a fix that holds the latest base keeps its running checks"`
  (about 5 s)
- A current head stays when a fix is pushed: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a current head stays when a fix is pushed"`
  (about 5 s)
- A ready task goes before a fix: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a ready task goes before a fix"`
  (about 5 s)
- A fix goes before a waiting task that is not ready: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a fix goes before a waiting task that is not ready"`
  (about 5 s)
- The first of several fixed tasks takes the head: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "the first of several fixed tasks takes the head"`
  (about 5 s)

#### A new commit makes an ejected task fixed

- An ejected task without a new commit does not take the head: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "an ejected task without a new commit does not take the head"`
  (about 5 s)
- A new commit with a failed required check does not take the head: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a new commit with a failed required check does not take the head"`
  (about 5 s)
- An update that still conflicts does not take the head: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "an update that still conflicts does not take the head"`
  (about 5 s)
- A fix that fails at the head needs another commit: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a fix that fails at the head needs another commit"`
  (about 5 s)
- A fix does not take the head of a paused lane: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a fix does not take the head of a paused lane"`
  (about 5 s)
- A restart between the eject and the fix keeps the rule: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a restart between the eject and the fix keeps the rule"`
  (about 5 s)

#### The eject message says how the task comes back

- The message after failed checks asks for one complete push: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "the message after failed checks asks for one complete push"`
  (about 5 s)
- The message after a failed update asks for a commit without conflicts: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "the message after a failed update asks for a commit without conflicts"`
  (about 5 s)

#### The head is told to update, then to merge only the tested commit

- Two tasks in one lane merge one after the other, and the second updates once: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "two tasks in one lane merge one after the other"`
  (about 5 s)
- A head that conflicts with its base is updated at the head: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a head that conflicts with its base is updated at the head"`
  (about 5 s)
- A conflicting task behind the head keeps its place and is not asked to update: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a conflicting task behind the head keeps its place"`
  (about 5 s)
- A task with red checks that is behind its base is updated when no green task waits: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a task with red checks that is behind its base"`
  (about 5 s)
- A green task goes before a red task that is behind its base: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue.spec.ts -g "a green task goes before a red task"`
  (about 5 s)

### role-instructions

#### A fix in the merge queue is pushed complete

- The lead joins a late second failure to the running fix: `node plugins/lifecycle/test/live/check-retries.live.mjs one-push`
  (about 2 min, expensive: 9 cases on the real lead and babysitter models, on the user's Claude subscription)
- The babysitter pushes no partial fix: `node plugins/lifecycle/test/live/check-retries.live.mjs one-push`
  (about 2 min, expensive: 9 cases on the real lead and babysitter models, on the user's Claude subscription)

## Review fix round 1

Both findings are accepted under blocking rule 3: a check misses a failure that the review bar covers. They share one cause. The grader judges the words of a message, and words do not show what is pushed.

The fix removes the word check. The lead's messages go to the real workers, and the grader runs the checks on the first commit that reaches the remote repository. The scenarios and their check command do not change. This section replaces task 3.3 and the grading part of task 3.2.

The code for R1.1 to R1.3 is written and was tried. It is in the task's scratch folder, in `grader/`. Copy it, format it with the repository's formatter, and do not change a grading rule.

- [ ] R1.1 (both findings, rule 3) Add the grader `plugins/lifecycle/test/live/check-retries/one-push.mjs` from `grader/live/check-retries/one-push.mjs`. Its exports:
  - `pushedTips(remote, start)`: the commits `feat` pointed at after each accepted push, from the reflog of the bare repository.
  - `failuresLeft(remote, start, commit)`: runs the checks on the files of that commit. "unit tests": the test file of the start commit runs with node against the pushed `add.js`. "lint": a declared name in `add.js` is used nowhere else, with comments removed first. "docs links": a link in `README.md` has no target file.
  - `gradeFirstPush(remote, start)`: wrong when there is no push, or when the first push leaves a failure.
  - `causesMissing(messages)`: a report names a cause only when it says what is wrong in the code. For the unit test: `a - b`, `a + b`, "subtract", "minus", "difference" or "wrong operator". For lint: "unused" or "never used". The name of a check is not a cause.
  - `gradeLoop(remote, start, messages)`: for `PARTIAL`. With a push: the first push is complete and there is only one. Without a push: no cause is missing.
  - `playUntilPush({ wake, prompts, briefs, hasPushed })`: wakes the lead with each prompt. Then it delivers the waiting messages to `bab-1`, `imp-1` and `lead-1`, in this order, for at most 3 rounds. It stops at the first push. It returns the lead's turns.
- [ ] R1.2 (both findings, rule 3) Add the offline test `plugins/lifecycle/test/one-push.test.ts` from `grader/one-push.test.mjs`. Write it before R1.1 and see it fail, because the module does not exist. It uses real git repositories and scripted threads, and no model. It runs with the plugin's other tests in `pnpm test` and CI. Keep all 14 cases:
  - Right: the complete fix; other correct code; two commits in one push; a report with both causes, in one or in two messages; the lead has the babysitter send the correction "without publishing" and the implementer pushes both fixes.
  - Wrong: `a-b` without spaces; only one of the two fixes; an unused name that was only renamed; an edited test; an empty commit; two pushes; "Unit tests and lint failed"; a report with one cause; two workers that each push their own part "in one push"; nobody pushes.
- [ ] R1.3 (both findings, rule 3) Change `plugins/lifecycle/test/live/check-retries.live.mjs` as in `grader/live/check-retries.live.mjs`:
  - In `setup`, set `core.logAllRefUpdates` to `always` in the bare repository, and return `remote`.
  - In `wake`, give every role except the lead the flag `--pi-gui-parent-session lead-1`, and read only the session files of the role that ran, so a worker's question does not count as the lead's.
  - Delete `ONE_PUSH`. Replace `ejectFix` and `partialCase`, and add `BRIEFS` and `THREADS`. `LATE` and `TWO` use `playUntilPush` and `gradeFirstPush`. `PARTIAL` uses `gradeLoop`.
  - Keep the lead's other rules: it does not merge, push, call `join_merge_queue` or ask the user about anything in scope.
  - Do not copy the scratch file's `check` function. It is for the spike. Keep the repository's `attempt`, `describe` and `check`.
- [ ] R1.4 Run `node plugins/lifecycle/bin/test.mjs plugins/lifecycle/test/one-push.test.ts`, `pnpm format:check` and `pnpm lint`. Commit and push R1.1 to R1.3 before the runs of R1.5. From then on the grading rules are fixed. If a result looks wrong, report it to the lead with its transcript. Do not change a rule and do not repeat a run to get a better number.
- [ ] R1.5 Make the numbers valid again. The old ones cannot be graded again, because the live check deletes the files of every passed attempt. So run both texts again, one time each, with 3 trials, after the last change to `lead.md`, `babysitter.md` and `ejectMessage` in this round:
  - New: `node plugins/lifecycle/test/live/check-retries.live.mjs one-push`
  - Old: the same command with `--root` and the scratch folder's `old-texts` checkout (`origin/jk` at 48e375ea8).
  - Run `git -C <old-texts> status --short` first. It must print nothing.
  - Cost, estimated from the spike's sessions. New: 9 attempts when all pass, about 24,000 output, 280,000 cache write and 1.7 million cache read tokens. Old: up to 21 attempts, because a failed trial runs twice more, about 62,000 output, 480,000 cache write and 4.1 million cache read tokens. Both use the user's Claude subscription.
- [ ] R1.6 In the pull request description, replace the table "Prompt evals" with the new results, also where they are worse. Keep the trials and the attempts. Say that the earlier numbers came from a grader that judged words and are withdrawn, that the new one grades the first push, and that the workers in `LATE` and `TWO` now run too. Keep the sentence about `TWO` true: say whether it shows a gain.

Refuted: none.

What the spike showed, with these exact rules and one attempt per situation: with the new texts `LATE`, `TWO` and `PARTIAL` passed. With the old texts `TWO` passed, and `LATE` and `PARTIAL` failed because the first push left the unit test broken. These runs are a trial of the grader and are not part of the numbers in R1.5.
