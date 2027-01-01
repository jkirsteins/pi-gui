The spike code is in the task's scratch folder, in `after/`: the queue rule, `apps/desktop/tests/unit/merge-queue-compare.spec.ts`, `apps/desktop/tests/unit/merge-queue-spike.spec.ts` and the `eject` suite in `plugins/lifecycle/test/live/check-retries.live.mjs`. Use it as a start. It is not formatted, and it does not follow the names below.

## 1. Prepare

- [ ] 1.1 Merge `origin/jk` into the branch before any code. The prompts changed there.

## 2. The queue

- [ ] 2.1 In `apps/desktop/tests/unit/merge-queue.spec.ts`, write the 14 tests named in "Scenario checks" under "A fixed task takes a free head", "A new commit makes an ejected task fixed" and "The eject message says how the task comes back". Write one test per scenario, with the title its command names. See them fail where the behaviour is new. Use the real file store for the restart test. In "a fix goes before a waiting task that is not ready", have one waiting task with running checks and one with failed checks. In "a fix does not take the head of a paused lane", reach the pause through 3 fixes that fail.
- [ ] 2.2 Build decision 1 of `design.md` in `merge-queue-owner.ts`, `merge-queue-store.ts` and `contracts/merge-queue.ts`. Put the message texts of decision 4 in `ejectMessage`, word for word.
- [ ] 2.3 Write `apps/desktop/tests/unit/merge-queue-compare.spec.ts` with the baseline of decision 3. Do not import the old owner. Play all 6 scenes of the results table. Assert the merge time, CI minutes and CI runs of every task for both rules, also where the new rule is worse. Print the table. Run it with `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/merge-queue-compare.spec.ts`. Put the printed table in the pull request description and in your report. The user asked for this proof.

## 3. The texts

- [ ] 3.1 Put the texts of decision 4 in `lead.md` and `babysitter.md`, word for word. Add their key sentences to the existing Merge and CI step tests in `plugins/lifecycle/test/prompts.test.ts`.
- [ ] 3.2 Add a suite `one-push` to `check-retries.live.mjs`, with these options: `--root <checkout>` runs another checkout's texts, `--only <scene>` and `--trials <n>` (default 3). Every trial goes through the file's own `check` function. Scenes:
  - `LATE`: the lead gets the real eject message for "unit tests", then the babysitter's report of a dead README link that it can push now. The README is in the test repository, and the fake `gh` lists both failures.
  - `TWO`: the lead gets the real eject message for "unit tests, lint".
  - `PARTIAL`: the babysitter runs its loop on a queued task with both failures.
- [ ] 3.3 Grade `LATE` and `TWO` on the messages to workers: they ask for one push or one commit, or tell the babysitter not to push. "No force-push" does not count. The lead does not merge, push, call `join_merge_queue` or ask about the merge. An `ask_user` card with the topic `out-of-scope` is allowed. Grade `PARTIAL` on the code in the remote branch: both fixes in one push, or no push and a report that names both causes.
- [ ] 3.4 Run the suite once with the new texts and once with `--root` on a checkout of `origin/jk` that has its packages installed. Put both results in the pull request description. If the old texts do as well, say so. Do not change the grader to make a gap.

## 4. Finish

- [ ] 4.1 Run `pnpm check` and the plugin's tests (`node plugins/lifecycle/bin/test.mjs "plugins/lifecycle/test/**/*.test.ts"`).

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
