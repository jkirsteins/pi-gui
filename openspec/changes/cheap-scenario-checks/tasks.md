## 0. Start from the base branch

- [x] 0.1 Merge `origin/jk` into this branch. In every conflict, take the base branch's side, then rebuild this change on it as the tasks below say. The earlier commits of this branch were written for the old "Verified by" format: drop their Takes parsing from spec lines, their `Verified by` fixtures and the old fenced-Takes plan.

## 1. Parse the cost of a check line

- [x] 1.1 In `plugins/lifecycle/src/spec.ts`, keep `CHECK_ITEM`. In `scenarioChecks`, read the cost line right under a check line with the two patterns in design.md. Add `takesSeconds?: number` and `expensive?: string` to `ScenarioCheck` and `Scenario`, and copy them from the matching check in `parseChange`. Units: `s` = 1, `min` = 60, `h` = 3600.

## 2. Design gate refuses a check without a duration

- [x] 2.1 In `designToBuild` (`plugins/lifecycle/src/gates.ts`), add option `durations?: boolean`. Unless it is `false`, push one failure per `scenarioChecks` entry with no `takesSeconds`: `tasks.md:<line> check of scenario "<name>" does not say how long it takes. Add a line under it, indented two spaces: (about <number> s|min|h).`, where `<line>` is the check line.
- [x] 2.2 Add durations to the mappings of the fixture in "design passes when the spec validates and tasks.md maps every scenario once" (`plugins/lifecycle/test/gates.test.ts`) and to every other test fixture that must pass the design gate.
- [x] 2.3 Write "design fails for each scenario check without a valid duration" in `plugins/lifecycle/test/gates.test.ts`, as its scenario says.
- [x] 2.4 In `plugins/lifecycle/extensions/lifecycle.ts`, the amend call becomes `designToBuild(snapshot, change, exec, { reviewBar: false, durations: false })`.
- [x] 2.5 Write "an amendment does not need durations on its checks" in `plugins/lifecycle/test/lifecycle-amend.test.ts`: approve a contract whose checks have cost lines, add a scenario whose check has no cost line, call `amend_contract`, and assert that it runs the new check and asks with the changes. It fails when the amend call passes `durations: true`.

## 3. The card shows the cost

- [x] 3.1 In `plugins/lifecycle/src/state.ts`, add `expensiveFromLifecycle(raw: string | undefined): string[]` (the non-empty strings of `expensiveChecks`, else `[]`) and `readExpensiveChecks(root: string): string[]` that reads `openspec/lifecycle.json` like `readBase`.
- [x] 3.2 Add `plugins/lifecycle/src/check-cost.ts` with `checkCost(scenarios: Scenario[], projectList: string[])` returning `{ count, totalSeconds, expensive: { scenario: string; command: string; seconds: number; why: string }[] }`, and `formatDuration(seconds: number): string` ("under a minute", "about 1 minute", "about <m> minutes"). Group by `verifiedBy`; a group's seconds are the largest `takesSeconds` of its scenarios. The why is the first `expensive` text of the group, else "The project lists checks that contain `<text>` as expensive."
- [x] 3.3 In `plugins/lifecycle/src/ask.ts`, add `export function costSection(changeDir: string, projectList: string[]): { markdown: string; expensive: number }`. `markdown` is the expensive section (when there is one), a blank line, and the Checks line, as design.md shows. Use `codeSpan` for commands. Add `export function checksTab(changeDir: string, projectList: string[]): DesignTab` with label `Checks (<k> expensive)` when `expensive > 0`, else `Checks`, and the same markdown.
- [x] 3.4 `designSummary(changeDir, change, projectList: string[] = [])` puts `costSection(...).markdown` first, then its existing parts.
- [x] 3.5 In `plugins/lifecycle/src/design-changes.ts`, change `designChanges(root, change, reason, current = changeDir(root, change), summary = "")`. Its `message` becomes `summary ? \`${head}\n\n${summary}\` : head`. Remove its call of `designSummary`.
- [x] 3.6 In the design approval block of `plugins/lifecycle/extensions/lifecycle.ts`, compute once `const projectList = readExpensiveChecks(root);`, `const summary = designSummary(shownDir, next.change, projectList);` and `const usual = [checksTab(shownDir, projectList), ...designTabs(shownDir)];`. Call `designChanges(root, next.change, next.reworkReason, shownDir, summary)`. Set `tabs: changes ? [changes.tab, ...usual] : usual` and the message to `changes ? changes.message : summary`. The amend card is not changed.
- [x] 3.7 Update the tests that compare the approval tabs with `designTabs(...)` alone, or the re-approval message with `designSummary(...)`, to the new tabs and to passing the summary in.
- [x] 3.8 Write "the approval summary shows the checks total and no expensive section when no check is expensive" in `plugins/lifecycle/test/ask.test.ts`, "the approval card lists the project's and the designer's expensive checks first" in `plugins/lifecycle/test/lifecycle-approval.test.ts`, and "the Checks tab comes first, and right after Changes on a re-approval" in `plugins/lifecycle/test/lifecycle-rework.test.ts`, each as its scenario says. The 20 s and 80 s values make the first test fail with the smallest duration (about 2 minutes) or a plain sum (about 4 minutes).

## 4. Checklist and instructions

- [x] 4.1 Add the checklist item from the spec to the `design` list in `plugins/lifecycle/src/gate-agent.ts`. Write "the design checklist asks that matrix, pixel and full UI suite checks are marked expensive" in `plugins/lifecycle/test/gate-agent.test.ts`.
- [x] 4.2 In `plugins/lifecycle/prompts/always.md`, rule 2 ends its format part with the text the role-instructions scenario quotes. Update the expected rule 2 string in "the prompts and gate checklists put scenario checks in tasks.md and none mentions Verified by" (`plugins/lifecycle/test/prompts.test.ts`) to match.
- [x] 4.3 Add the three lines from the role-instructions spec to `plugins/lifecycle/prompts/designer.md`, after the line about the `## Scenario checks` section. Write "the rules and the designer state each check's duration, prefer cheap checks and mark expensive ones" and "the cost code and the designer prompt name no project, platform or suite" in `plugins/lifecycle/test/prompts.test.ts`.

## 5. Finish

- [x] 5.1 Run every scenario check of this change and the whole `plugins/lifecycle` test suite once. Commit, push, and open the new draft pull request with `--base jk`.

## Scenario checks

### design-gate

#### Every scenario has a runnable check

- A scenario without a check blocks the gate: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design fails on a missing, a duplicate and an orphan scenario check, naming file and line"`
  (about 1 s)
- A complete change passes: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design passes when the spec validates and tasks.md maps every scenario once"`
  (about 1 s)

#### Every scenario check states how long it takes

- A check without a duration blocks the gate: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design fails for each scenario check without a valid duration"`
  (about 1 s)

#### An amendment does not need durations

- An amendment with a check without a duration: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-amend.test.ts "an amendment does not need durations on its checks"`
  (about 2 s)

#### The approval request shows the checks total

- Every card shows the total, and cheap checks get no expensive section: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "the approval summary shows the checks total and no expensive section when no check is expensive"`
  (about 1 s)

#### The approval request lists expensive checks first

- The card lists the project's and the designer's expensive checks first: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-approval.test.ts "the approval card lists the project's and the designer's expensive checks first"`
  (about 2 s)

#### The approval card carries the checks as a tab

- The Checks tab on a first approval and on a re-approval: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-rework.test.ts "the Checks tab comes first, and right after Changes on a re-approval"`
  (about 2 s)

#### The checklist asks that expensive checks are marked

- The checklist asks about unmarked expensive checks: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gate-agent.test.ts "the design checklist asks that matrix, pixel and full UI suite checks are marked expensive"`
  (about 1 s)

#### The plugin knows no project's checks

- The cost code and the designer prompt name no project or suite: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the cost code and the designer prompt name no project, platform or suite"`
  (about 1 s)

### role-instructions

#### The designer prefers cheap checks and states their cost

- The rules and the designer's instructions cover check cost: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the rules and the designer state each check's duration, prefer cheap checks and mark expensive ones"`
  (about 1 s)

## Review fix round 2

- [x] R2.1 (Rule 3: the re-approval test reads only the Checks tab's label and the message. The reviewer emptied the re-approval Checks tab's markdown and the check still passed. The desktop card shows only the tabs, so all cost text could vanish on a re-approval.) In `plugins/lifecycle/test/lifecycle-rework.test.ts`, test "the Checks tab comes first, and right after Changes on a re-approval", after the `deepEqual` on the second card's labels, add: `const checks = secondTabs[1]!.markdown;`, `assert.ok(checks.startsWith("**Expensive checks**"), checks);`, `assert.ok(checks.includes("The project lists checks that contain \`run-ui-suite\` as expensive."), checks);` and `assert.ok(checks.includes("**Checks:** 3 checks, about 8 minutes for one pass, 1 of them expensive."), checks);`. Keep the existing message assertion. No product code changes: the test fails with the reviewer's mutation because `checks` is empty. This matches the reworded scenario "The Checks tab on a first approval and on a re-approval".
- [x] R2.2 (Rule 3: changing the `h` multiplier in `UNIT_SECONDS` (`plugins/lifecycle/src/spec.ts`) from 3600 to 60 passes every cost check, because no fixture uses `h`.) In `plugins/lifecycle/test/ask.test.ts`, test "the approval summary shows the checks total and no expensive section when no check is expensive", add a fourth scenario `four` with the command `node b.mjs` and the duration `about 1 h`, after `three`. Change the expected line to `"**Checks:** 3 checks, about 63 minutes for one pass."` (80 + 120 + 3600 = 3800 s). With `h` = 60 the total is 260 s ("about 4 minutes"). With the smallest duration per command it is 3740 s ("about 62 minutes"). With a plain sum it is 3820 s ("about 64 minutes"). So all three mutations fail. No product code changes. This matches the reworded scenario "Every card shows the total, and cheap checks get no expensive section".
- [x] R2.3 Commit the edited `openspec/changes/cheap-scenario-checks/specs/design-gate/spec.md` with these two test changes. Run the two checks once, then push.

Refuted findings: none.
