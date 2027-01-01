# Tasks

Paths are under `plugins/lifecycle/`. Write the tests first and see them fail.

## 1. Tests

- [x] 1.1 In `test/support/checks.ts`, give `writeReplies` an optional third parameter `required?: readonly string[]` and pass it to `graphqlAnswer`. In `test/lifecycle-merge-card.test.ts`, let `setReply` take and pass on the same parameter, and record the dialog's `decisionType` in each `SelectCall`.
- [x] 1.2 In `test/lifecycle-merge-card.test.ts`, write the two tests named under `## Scenario checks` for `task-stages`, from their scenarios. Use `setReply(<json>, ["ci"])` with no checks for a required check that is not reported. For checks that cannot be read, set `baseRefName` to `""`. Run the command with `runCommand("lifecycle-merge-check", "")`.
- [x] 1.3 In `test/lead-decisions.test.ts`, change the last part (`asked`) of the test `on Lead decides for merge an open pull request joins the merge queue before its checks pass`: the settle shows exactly one card, whose first line is "PR #21 is ready. Merge it?", and emits no join.

## 2. Code

- [x] 2.1 In `src/merge-ready.ts`, add `isConflictPending(json: string): boolean` as `design.md` Decision 1 says. Add the optional field `conflictPending?: true` to `MergeReadiness`. Set it in the last return of `refreshMergeReady` only when it is true, so that the existing exact comparisons stay valid.
- [x] 2.2 In `src/card-body.ts`, give `cardBody` an optional last parameter `conflictPending?: boolean`. When it is true, add this line between the pull request link and the summary: `This pull request conflicts with its base branch, and its required checks have not passed on this commit.`
- [x] 2.3 In `extensions/lifecycle.ts`, in `settleMonitor`, offer the card on `(ready || conflictPending) && ctx.hasUI && !mergeCard`, and pass `conflictPending` to `cardBody`.

## 3. Finish

- [x] 3.1 Run the scenario checks, all plugin tests with `node bin/test.mjs` in `plugins/lifecycle`, and `pnpm check` at the root. Commit and push.

## Scenario checks

### task-stages

#### A conflicting pull request is offered for merging before its checks pass

- A conflicting pull request whose checks did not run gets the merge card: `node --test --test-reporter=tap --test-name-pattern="^a conflicting pull request whose checks did not run gets the merge card$" plugins/lifecycle/test/lifecycle-merge-card.test.ts | grep -Ec "^ok [0-9]+ - a conflicting pull request whose checks did not run gets the merge card$"`
  (about 5 s)
- Without a known conflict, or with a failed check, the card waits: `node --test --test-reporter=tap --test-name-pattern="^without a known conflict, or with a failed check, the card waits$" plugins/lifecycle/test/lifecycle-merge-card.test.ts | grep -Ec "^ok [0-9]+ - without a known conflict, or with a failed check, the card waits$"`
  (about 5 s)

### lead-decisions

#### On Lead decides for Merge an open pull request joins the merge queue without the merge card

- On Lead decides for merge an open pull request joins the merge queue before its checks pass: `node --test --test-reporter=tap --test-name-pattern="^on Lead decides for merge an open pull request joins the merge queue before its checks pass$" plugins/lifecycle/test/lead-decisions.test.ts | grep -Ec "^ok [0-9]+ - on Lead decides for merge an open pull request joins the merge queue before its checks pass$"`
  (about 5 s)

## Review fix round 1

The finding is accepted. Paths are under `plugins/lifecycle/`. No product code and no check command changes. One scenario gets new words.

- [x] R1.1 Finding 1 (rule 3: the check misses a failure that the review bar covers). The failed case has one required check, and it failed. So no required check is pending, and the case gives no card even when the code ignores failures. The case needs a second required check that is still pending.
  - In `test/lifecycle-merge-card.test.ts`, in the test `without a known conflict, or with a failed check, the card waits`, replace the line `t.setReply(reply, ["ci"]);` with:

    ```ts
    t.setReply(reply, label === "failed" ? ["ci", "lint"] : ["ci"]);
    ```

    `lint` is then required and not reported. Change nothing else in the test.
  - Prove the test. It passes on the current code, because the code is correct. In `src/merge-ready.ts`, temporarily replace the return line of `isConflictPending` with the line below. Run the check command of this scenario. It must print `0` and exit 1, and the test must fail with the message `failed` and `1 !== 0`. Then restore the line and run the command again. It must print `1` and exit 0.

    ```ts
    return pr?.state === "OPEN" && pr.outcome.unfinished.length > 0 && pr.mergeable === "CONFLICTING" && !pr.isDraft;
    ```

  - Commit the test together with the edits under `openspec/changes/merge-card-on-conflict/` (`tasks.md` and `specs/task-stages/spec.md`), and push. Do not commit the temporary line.
