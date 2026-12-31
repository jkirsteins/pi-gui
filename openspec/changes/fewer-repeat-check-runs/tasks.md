## 1. Shared rules, lead, implementer and babysitter

Read `design.md` first. Its Decisions hold the final texts. All tests go in `plugins/lifecycle/test/prompts.test.ts`. Use its helpers `read`, `section` and `hasLines`, and pin each new line word for word. Write each test first and see it fail. Do not run whole-repo suites after each scenario.

- [x] 1.1 Write "a spec-only change causes no check run". It pins both sentences of decision 1 in rule 5 and checks that "run the checks yourself" is gone. Then make decision 1.
- [x] 1.2 Write "the lead leaves the checks of a gate to the gate". It pins the Build line and checks that no prompt file contains "every check runs once more". Then make decision 6. In the test "review fixes are amended in review and re-checked at monitor", delete the removed sentence from the pinned line.
- [x] 1.3 Write "the implementer runs whole-repo suites once". It pins the new line, checks that the line on each scenario starts with "- After each scenario passes: commit and push.", and checks that this line does not contain "baseline". Then make decision 3.
- [x] 1.4 Write "the babysitter runs the scenario checks only after its code fix". It pins the new line and checks that "After anything you push" is gone. Then make decision 4. Delete the three old assertions on the replaced line: in "the babysitter merges the base only for the merge queue's update, with no local checks", in "the prompts know one kind of task and no Plan", and in "the prompts and gate checklists put scenario checks in tasks.md and none mentions Verified by".

## 2. Failing tests outside the task's own work

- [x] 2.1 Write "two runs tell flaky from broken". It pins rule 13. Then make decision 2.
- [x] 2.2 Write "the babysitter re-runs a failed CI job once". It pins the new item inside step 4, and checks that the item comes after the line that leaves a failing optional check alone and before the line that starts with "For every other failure". Then make decision 5.
- [x] 2.3 Write "the lead finds or files the task for a flaky test". It pins the new line and checks that it directly follows the line on out-of-scope findings. Then make decision 7.

## 3. Finish

- [ ] 3.1 Run the lifecycle suite (`pnpm --dir plugins/lifecycle test`) and `pnpm check` once, before you report. Run them again only if the code changed since.

## Scenario checks

### role-instructions

#### Roles do not repeat check runs

- A spec-only change causes no check run: `node --test --test-reporter=tap --test-name-pattern="^a spec-only change causes no check run$" plugins/lifecycle/test/prompts.test.ts | grep -Ec "^ok [0-9]+ - a spec-only change causes no check run$"`
- The lead leaves the gate's checks to the gate: `node --test --test-reporter=tap --test-name-pattern="^the lead leaves the checks of a gate to the gate$" plugins/lifecycle/test/prompts.test.ts | grep -Ec "^ok [0-9]+ - the lead leaves the checks of a gate to the gate$"`
- The implementer runs whole-repo suites once: `node --test --test-reporter=tap --test-name-pattern="^the implementer runs whole-repo suites once$" plugins/lifecycle/test/prompts.test.ts | grep -Ec "^ok [0-9]+ - the implementer runs whole-repo suites once$"`
- The babysitter runs the scenario checks only after its code fix: `node --test --test-reporter=tap --test-name-pattern="^the babysitter runs the scenario checks only after its code fix$" plugins/lifecycle/test/prompts.test.ts | grep -Ec "^ok [0-9]+ - the babysitter runs the scenario checks only after its code fix$"`

#### A failing test outside the task's own work runs at most twice

- Two runs tell flaky from broken: `node --test --test-reporter=tap --test-name-pattern="^two runs tell flaky from broken$" plugins/lifecycle/test/prompts.test.ts | grep -Ec "^ok [0-9]+ - two runs tell flaky from broken$"`
- The babysitter re-runs a failed CI job once: `node --test --test-reporter=tap --test-name-pattern="^the babysitter re-runs a failed CI job once$" plugins/lifecycle/test/prompts.test.ts | grep -Ec "^ok [0-9]+ - the babysitter re-runs a failed CI job once$"`
- The lead has no unrelated broken test fixed in the task: `node --test --test-reporter=tap --test-name-pattern="^the lead has no unrelated broken test fixed in the task$" plugins/lifecycle/test/prompts.test.ts | grep -Ec "^ok [0-9]+ - the lead has no unrelated broken test fixed in the task$"`

#### A flaky test gets a backlog task without a card

- The lead finds or files the task for a flaky test: `node --test --test-reporter=tap --test-name-pattern="^the lead finds or files the task for a flaky test$" plugins/lifecycle/test/prompts.test.ts | grep -Ec "^ok [0-9]+ - the lead finds or files the task for a flaky test$"`

#### The instructions know one kind of task

- No prompt mentions Plan or a task kind: `node --test --test-reporter=tap --test-name-pattern="^the prompts know one kind of task and no Plan$" plugins/lifecycle/test/prompts.test.ts | grep -Ec "^ok [0-9]+ - the prompts know one kind of task and no Plan$"`

## Review fix round 1

All prompt files are in `plugins/lifecycle/prompts/`. All tests are in `plugins/lifecycle/test/prompts.test.ts`. Edit the test first, run it with its command under "Scenario checks" and see it fail, then edit the prompt. Copy the texts word for word.

- [x] R1.1 (finding 1, rule 3) The check passes when the optional-check line is reversed. In the test "the babysitter re-runs a failed CI job once", replace the value of `optional` with `lines.indexOf(...)` of this whole line, which starts with 3 spaces. No prompt changes. Proof: change "Then leave a failing optional check alone" to "Do not leave a failing optional check alone" in `babysitter.md`, see the test fail, and undo that edit.

  ```text
     - In the merge queue or not: read `.pi-gui/bundled-plugins/lifecycle/state.json` in the worktree. The task is in the merge queue when it has `mergeApproval`. Then leave a failing optional check alone: no push and no re-run for it, because a push starts the queue's checks again.
  ```

- [x] R1.2 (finding 2, rule 2) After an empty commit for another check, a new CI run has attempt 1, and the babysitter would start one more run of a test it already reported. In `babysitter.md`, step 4, and in the same line of the test "the babysitter re-runs a failed CI job once", replace "When `gh run view <run id> --json attempt` prints 1, start the second with `gh run rerun <run id> --failed`. When it prints 2 or more, the second run is used: start no other." with "When `gh run view <run id> --json attempt` prints 1 and you have not reported this test on the same code, start the second with `gh run rerun <run id> --failed`. Otherwise the second run is used: start no other." The test fails before the prompt edit because it pins the whole line.
- [ ] R1.3 (finding 4, rule 2) The lead's line on an eject asks for a fix of every cause, against rule 13. Add the test "the lead has no unrelated broken test fixed in the task" directly before the test "the lead finds or files the task for a flaky test". It asserts that `section(read("lead.md"), "Merge")` includes the sentence below. Then, in `lead.md`, Merge, in the line that starts with "- When pi-gui ejects the task from the head", add the sentence after "(a behaviour fix goes to the implementer).". The test fails before because the sentence is not there.

  ```text
  A broken test that covers no code this task changed (rule 13) is an out-of-scope finding: do not have it fixed in this task, also when the message asks for a fix.
  ```

- [ ] R1.4 (finding 5, rule 2) The new sentence also covers the designer's `check_gate` with `build`, which the Design section asks for. In `lead.md`, Build, and in the test "the lead leaves the checks of a gate to the gate", replace "At every stage, never ask a worker to run checks that a gate will run." with "At every stage, never ask a worker to run scenario checks that a gate will run." The test fails before the prompt edit because it pins the whole line.
- [ ] R1.5 (finding 6, rule 2) For a spec-only change, rule 5 and the implementer's instructions disagree. In `always.md`, rule 5, and in the test "a spec-only change causes no check run", replace "Run no tests and no scenario checks because of a change that touches only files under `openspec/`." with "Whatever your role's instructions say, run no tests and no scenario checks because of a change that touches only files under `openspec/`." The test fails before the prompt edit because it pins both sentences.
- [ ] R1.6 Commit the edits under `openspec/changes/fewer-repeat-check-runs/` with the first fix. After the last fix, run `pnpm --dir plugins/lifecycle test` and `pnpm check` once.

Refuted:

- Finding 3 (closest to rule 2, no material consequence): the path is real, but nothing breaks on it. The queue's re-run passes, the merge goes on, and no test runs a third time. The contract covers a flaky test that a worker reports, and here no worker sees one. The test is reported when it next fails where a role sees it. The fix belongs in the queue's message, and the merge queue is out of scope. `design.md` now names this limit.
