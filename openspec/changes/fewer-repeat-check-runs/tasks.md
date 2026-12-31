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

#### A flaky test gets a backlog task without a card

- The lead finds or files the task for a flaky test: `node --test --test-reporter=tap --test-name-pattern="^the lead finds or files the task for a flaky test$" plugins/lifecycle/test/prompts.test.ts | grep -Ec "^ok [0-9]+ - the lead finds or files the task for a flaky test$"`

#### The instructions know one kind of task

- No prompt mentions Plan or a task kind: `node --test --test-reporter=tap --test-name-pattern="^the prompts know one kind of task and no Plan$" plugins/lifecycle/test/prompts.test.ts | grep -Ec "^ok [0-9]+ - the prompts know one kind of task and no Plan$"`
