## 0. Set up

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes.
- [x] 0.2 Run `pnpm install` at the repository root. The worktree has no `node_modules`.
- [x] 0.3 Read "Bootstrapping" in `design.md`. This change itself stays in the old format: do not remove the `Verified by` lines from this change's delta specs, and do not add a `## Scenario checks` section to this file. The installed app gates this task and reads those lines.

All paths below are under `plugins/lifecycle/` unless they start with `openspec/`. The section format is in `design.md`, "The mapping format".

## 1. Tests first (each new test fails before sections 2 to 4)

- [x] 1.1 Add `test/support/scenario-checks.ts` with `export function splitChecks(specs: Record<string, string>): { specs: Record<string, string>; tasks: string }`. The keys are capability names. For each spec text it tracks the last `### Requirement: <name>` and `#### Scenario: <name>` heading, removes every line that matches `/^\s*-\s*\*\*Verified by:\*\*\s*`(.+)`\s*$/`, and records its command for that capability, requirement and scenario. `tasks` is `""` when no line was found. Otherwise it is `"## Scenario checks\n"`, then for each capability `"\n### <capability>\n"`, for each requirement `"\n#### <requirement>\n\n"`, and one line ``"- <scenario>: `<command>`\n"`` per recorded check, in file order. Old-format fixtures go through this helper (section 5). New tests write `tasks.md` text by hand.
- [x] 1.2 `test/gates.test.ts`:
  - Change `worktree(spec?: string, tasks?: string)`. When `spec` is given and `tasks` is undefined, it runs `splitChecks({ a: spec })`, writes the split spec to `specs/a/spec.md`, and writes `tasks.md` when the split `tasks` is not empty. When `tasks` is given, it writes `spec` and `tasks` unchanged.
  - Replace test "design passes when the spec validates and every scenario has a check" with "design passes when the spec validates and tasks.md maps every scenario once". It calls `worktree(twoChecks)` (split by the helper, so the spec has no `Verified by` line) and expects `{ ok: true, failures: [] }`. Before section 2 it fails: the old parser finds no `Verified by` lines.
  - Replace test "design fails with one line per scenario that has no check, naming file and line" with "design fails on a missing, a duplicate and an orphan scenario check, naming file and line". Spec, under `## ADDED Requirements` / `### Requirement: A` / `The system SHALL a.`: scenario `one` with WHEN, THEN and the line ``- **Verified by:** `npm test -- one` ``, then scenarios `two` and `three` with WHEN and THEN only. Put the `#### Scenario: one` heading on line 6. Tasks, given as the second argument: lines 1 to 10 are `## Scenario checks`, blank, `### a`, blank, `#### A`, blank, `` - two: `npm test -- two` ``, `` - two: `npm test -- two b` ``, `` - three: `npm test -- three` ``, `` - gone: `npm test -- gone` ``. Assert `ok: false` and exactly 3 failures. One matches `/specs\/a\/spec\.md:6\b/` and contains `"one"`. One matches `/tasks\.md:8\b/` and contains `"two"`. One matches `/tasks\.md:10\b/` and contains `"gone"`. Before section 2 it fails: the old gate reports `two` and `three` as missing. Delete the constant `missingCheck`, which nothing else uses.
  - Replace test "build fails when the spec changed after the design was approved" with "build fails when a mapped check command changed after the design was approved". `root = worktree(twoChecks)`, `approved = specFingerprint(root, "c1")`, the pr gate passes with `approved`. Rewrite `tasks.md` with `npm test -- two` replaced by `true`. Assert the fingerprint differs from `approved`, and `buildToPr(root, "c1", fake(pushed), approved)` fails with a failure that matches `/specs changed after the design was approved/`. Before section 3 it fails: the fingerprint does not read `tasks.md`.
  - Replace test "the spec fingerprint ignores files outside the delta specs" with "the spec fingerprint ignores tasks.md outside its scenario checks". Call `worktree(spec, tasks)` with the spec `splitChecks({ a: twoChecks }).specs.a` and these tasks, where `TASK LINE` stands for an unchecked task line for task 1.1 with the text `Do it` (a dash, a space and `[ ]` before `1.1 Do it`):

    ```markdown
    ## 1. Build

    TASK LINE

    ## Scenario checks

    ### a

    #### A

    - one: `npm test -- one`
    - two: `npm test -- two`
    ```

    Take `before`. Rewrite `tasks.md` with task 1.1 ticked (`[x]` instead of `[ ]`), an unchecked task line `1.2 More` after it, and this section appended at the end, where `TASK LINE` is an unchecked task line `1.1 Fix it`:

    ```markdown
    ## Review fix round 1

    TASK LINE

    - one: `true`
    ```

    Assert the fingerprint equals `before`. Then change `npm test -- one` to `true` inside `## Scenario checks` and assert the fingerprint differs. Before section 3 the second assertion fails.

  - In "the fingerprint covers the review bar and nothing else in design.md": `rmSync` the change's `tasks.md` at the start, and compute `expected` from the split spec text (`splitChecks({ a: twoChecks }).specs.a`), not from `twoChecks`. This keeps the rule that a change without the section hashes as before.
  - In "a check that passed on the same tree is not run again by the pr or monitor gate" and the other `gitTask` tests: write the split spec and `openspec/changes/x/tasks.md` from `splitChecks({ a: oneScenario(...) })` before the commit. The archived folder then carries `tasks.md`, and this test proves the monitor gate reads the mapping of an archived change.
- [x] 1.3 `test/ask.test.ts`: add test "the approval request shows each scenario with the command tasks.md maps to it". Change folder: `specs/greeting/spec.md` with `## ADDED Requirements`, `### Requirement: Greet`, `The system SHALL greet.`, scenario `Hello` (WHEN, THEN, and the line ``- **Verified by:** `node --test old` ``) and scenario `Bye` (WHEN, THEN). `tasks.md`: `## Scenario checks`, `### greeting`, `#### Greet`, `` - Hello: `node --test hello` ``, `` - Bye: `node --test bye` ``. Assert `designSummary(dir, "c")` contains `node --test hello` and `node --test bye` and not `node --test old`. Let `details = specOutline(dir).groups[0].items[0].details`. Assert the last line of `details[0].markdown` is `` - **Check:** `node --test hello` `` and the last line of `details[1].markdown` is `` - **Check:** `node --test bye` ``. Before sections 2 and 3 it fails.
- [x] 1.4 `test/lifecycle-amend.test.ts`:
  - `approved()` and every later write of `SPEC_PATH` write the spec through `splitChecks({ greeting: ... })`, plus `openspec/changes/greeting/tasks.md`. The scenario helpers stay as they are.
  - In "an amendment runs only the checks of added and changed scenarios and asks with the changes": the first scenario's command changes only in `tasks.md`, the spec text of that scenario stays the same. The card assertions become `/^\s*-- \*\*Check:\*\* `true`/m` and `/^\s*\+- \*\*Check:\*\* `test -f reworded`/m`. The fingerprint assertions compare with `specFingerprint` of the current change, which now covers `tasks.md`.
  - In "a failed amendment check shows no card and gives the lead its findings": also assert the prompt sent to the gate model contains the mapped command of the approved scenario that did not change. Before section 3 it fails: the approved `tasks.md` is not among the inputs.
- [x] 1.5 `test/prompts.test.ts`:
  - Add test "the prompts and gate checklists put scenario checks in tasks.md and none mentions Verified by". Read `prompts/always.md` and take the line that starts with `2. `. Assert it is the line of task 4.1. Assert `prompts/implementer.md` and `prompts/babysitter.md` have the lines of task 4.4. Import `buildGatePrompt` from `../src/gate-agent.ts`: assert `buildGatePrompt("design", [])` contains the design item 1 of task 4.6, and `buildGatePrompt("amendment", [])` contains its amendment item 1. Walk every file under `prompts/` and `src/` and assert none contains `Verified by`.
  - Rename "the designer instructions cover spikes, verified-by lines, check_gate build and reporting to the lead" to "the designer instructions cover spikes, scenario checks in tasks.md, check_gate build and reporting to the lead". Replace its assertion `/\*\*Verified by:\*\*/` with: the file has the line of task 4.2.
  - In "review fixes are amended in review and re-checked at monitor", expect the two designer lines of task 4.3.
  - In "the reviewer judges each check against the review bar", expect the reviewer line of task 4.5.
- [x] 1.6 Run `node --test "test/**/*.test.ts"` and confirm each new or changed test above fails for the reason given.

## 2. Reading the mapping and the design gate

- [x] 2.1 `src/spec.ts`:
  - Move the body of `reviewBar` into `function sectionLines(path: string, heading: string): { text: string; line: number; code: boolean }[] | undefined`. It returns the lines under the first `## <heading>` (compared trimmed and lower-case) up to the next level-2 heading, with their 1-based line numbers. `code` is true inside a fenced block. It keeps today's fence rules. It returns undefined when the file or the heading is missing.
  - `reviewBar(changeDir)` joins `sectionLines(join(changeDir, "design.md"), "review bar")` and trims blank lines at both ends, as today. Add `checksSection(changeDir)`, the same for `tasks.md` and `"scenario checks"`.
  - Add `export interface ScenarioCheck { capability: string; requirement: string; scenario: string; command: string; line: number }` and `export function scenarioChecks(changeDir: string): ScenarioCheck[]`. Over `sectionLines(tasks.md, "scenario checks")`, skipping `code` lines: `/^ {0,3}###[ \t]+(.+?)[ \t]*$/` sets the capability and clears the requirement; `/^ {0,3}####[ \t]+(.+?)[ \t]*$/` sets the requirement; `/^[-*][ \t]+(.+?):[ \t]+`(.+)`[ \t]*$/` adds an entry with the current capability and requirement (`""` when not set yet), the trimmed name, the trimmed command and the line.
  - `Scenario` gets `capability: string`: the spec's folder relative to `specs/`, joined with `/`. `parseChange` drops `VERIFIED_BY`. It sets `verifiedBy` from the first entry of `scenarioChecks(changeDir)` with the same capability, requirement and scenario name. Update the doc comment of `verifiedBy`: the command `tasks.md` maps to the scenario.
- [x] 2.2 `src/gates.ts`, `designToBuild`:
  - A scenario without `verifiedBy` gives this failure:

    ```text
    `${s.file}:${s.line} scenario "${s.name}" has no check. Add the line - ${s.name}: \`<command that fails when the behaviour is wrong>\` under ### ${s.capability} and #### ${s.requirement} in the ## Scenario checks section of tasks.md.`
    ```

  - Then, over `scenarioChecks(dir)` in order, an entry whose key matches no parsed scenario gives:

    ```text
    `tasks.md:${e.line} maps "${e.scenario}" under "${e.capability} / ${e.requirement}", but no delta spec has that scenario.`
    ```

    An entry whose key was already seen gives:

    ```text
    `tasks.md:${e.line} maps scenario "${e.scenario}" of "${e.capability} / ${e.requirement}" a second time. Keep one check per scenario.`
    ```

  - Update the doc comment: every scenario has exactly one check in `tasks.md`.
- [x] 2.3 `src/amend.ts`, `amendmentChanges`: use `s.capability` instead of the local `capability` helper, and delete the helper.

## 3. The contract

- [x] 3.1 `src/gates.ts`, `folderFingerprint`: after the review bar, when `checksSection(dir)` is defined, `hash.update(\`tasks.md#scenario-checks\n${section with each whitespace run made one space, trimmed}\n\`)`. Update its doc comment.
- [x] 3.2 `src/gates.ts`: the fingerprint failure of `buildToPr` becomes "The change's specs changed after the design was approved (the review bar in design.md and the scenario checks in tasks.md count as part of them). Go back to design (set_stage design) and get the changed spec approved again." The one in `monitorEntry` becomes "The change's specs differ from the ones the user approved (the review bar in design.md and the scenario checks in tasks.md count as part of them). Have the designer write the intended text, then call amend_contract."
- [x] 3.3 `src/design-changes.ts`, `readContractTexts`: when `checksSection(dir)` is defined, add `"tasks.md"` -> `` `## Scenario checks\n\n${section}\n` ``. Update its doc comment.
- [x] 3.4 `src/amend.ts`: `snapshotApprovedCopy` also copies `tasks.md` of the approved copy when it exists, as it does `design.md`. `amendmentFiles` adds `{ path: "approved/tasks.md", content }` after the approved specs when the approved copy has `tasks.md`.
- [x] 3.5 `src/ask.ts`, `specOutline`: read `scenarioChecks(changeDir)` once. Give each group the title `relative(specsDir, dirname(path))` joined with `/`. For each detail, find the first entry with the group's title, the item's title and the detail's title. When found, the detail's markdown is its text, a newline, and `` `- **Check:** ${codeSpan(command)}` `` (only the check line when the text is empty). Update the doc comment of `designSummary`: the command is the one `tasks.md` maps.
- [x] 3.6 `extensions/lifecycle.ts`, `amend_contract`: the reply "The specs and the review bar match the approved ones: nothing to amend." becomes "The specs, the review bar and the scenario checks match the approved ones: nothing to amend."

## 4. Prompts and checklists

Each line below is the exact new text, shown in a code block. Replace the whole old line.

- [x] 4.1 `prompts/always.md`, rule 2:

  ```text
  2. Specs describe behaviour and carry no check commands. Every scenario has a check: a command that needs no human and exits non-zero when the behaviour is wrong. The change's `tasks.md` maps each scenario to its check in a `## Scenario checks` section: a `### <capability>` heading, a `#### <requirement>` heading, then one line per scenario, exactly `- <scenario name>: \`<command>\``. A scenario that cannot be given such a command is reworded into something measurable or cut from scope with the user's agreement. "Verified manually" does not exist.
  ```

- [x] 4.2 `prompts/designer.md`, the line that starts "- In a Spec task, every scenario gets its check":

  ```text
  - In a Spec task, map every scenario to its check in the `## Scenario checks` section of the change's `tasks.md`, as rule 2 shows. Put no check commands in the specs. The command needs no human and exits non-zero when the behaviour is wrong. Prefer a named test. Name the test file even though it does not exist yet; the implementer writes it first.
  ```

- [x] 4.3 `prompts/designer.md`, "Review findings". The line that starts "- Fixing a test":

  ```text
  - Fixing a test, adding a regression test, or changing code so a check passes is not a contract change, as long as every scenario's text and the check command `tasks.md` maps to it stay the same. Such fixes go only into the fix plan.
  ```

  The line that starts "- If a fix changes what a scenario says":

  ```text
  - If a fix changes what a scenario says (in a Plan task, what the approved plan does), change the contract yourself in the review stage: edit the change's delta specs (in a Plan task, the plan file above its `Review fix round` sections). Map every new or changed scenario to its check in the `## Scenario checks` section of `tasks.md`, and put its test in the fix plan, with a task to commit your spec edits with the fix. Report each added, removed or reworded scenario to the lead. The task does not go back to design: the lead records the change with `amend_contract` after the fixes are pushed.
  ```

- [x] 4.4 `prompts/implementer.md`, the line that starts "- Work one scenario at a time":

  ```text
  - Work one scenario at a time. Write the test or script that the change's `tasks.md` maps to the scenario under `## Scenario checks` first, run it and see it fail, then make it pass.
  ```

  `prompts/babysitter.md`, the line that starts "- After anything you push":

  ```text
  - After anything you push, re-run the check commands in the `## Scenario checks` section of the change's `tasks.md` in a Spec task. In a Plan task re-run the repository's checks. Either way a fix cannot break acceptance.
  ```

- [x] 4.5 `prompts/reviewer.md`, the line that starts "- Judge each scenario's":

  ```text
  - Judge each scenario's check, mapped in the `## Scenario checks` section of the change's `tasks.md`, against the review bar in the change's `design.md`. The bar says what the checks prove and what they leave out. What they leave out is an accepted risk. A check gap is BLOCKING only under rule 3: you ran the check against a failure the bar covers, and it still passed.
  ```

- [x] 4.6 `src/gate-agent.ts`. Design item 1:

  ```text
  Every scenario's check command in the `## Scenario checks` section of tasks.md could actually fail if the behaviour were wrong. A command such as `true`, or one that only builds or lints, does not prove a behaviour scenario.
  ```

  Design item 2:

  ```text
  Every check command can run without a human: nothing to look at, click or confirm by hand.
  ```

  Amendment item 1:

  ```text
  Every scenario marked "Added", and every scenario marked "Changed" (its lines that start with "+" or a space), has a check command on its "Check:" line that could actually fail if the behaviour were wrong. A command such as `true`, or one that only builds or lints, does not prove a behaviour scenario.
  ```

  Amendment item 2:

  ```text
  Each of those check commands can run without a human: nothing to look at, click or confirm by hand.
  ```

- [x] 4.7 Run `grep -rn "Verified by" prompts src extensions`. It prints nothing.

## 5. Existing fixtures

- [x] 5.1 Move every old-format fixture that a gate, the approval summary, the outline or an amendment reads onto the mapping, through `splitChecks` or a hand-written `tasks.md`: `test/spec.test.ts` (the check command now comes from `tasks.md`; keep the test names), `test/ask.test.ts`, `test/design-changes.test.ts`, `test/lifecycle-gate-runs.test.ts`, `test/lifecycle-monitor.test.ts`, `test/lifecycle-rework.test.ts`, and `test/fixtures/approval-change/` (add `tasks.md` with the mapping and remove the line from its spec). Where a test lists the files of the approved copy, add `tasks.md`.
- [x] 5.2 Run `node --test "test/**/*.test.ts"` in `plugins/lifecycle`. Everything passes. Then run `pnpm check` at the repository root and fix anything this change broke.

## 6. Remove the main-spec check command

- [x] 6.1 Delete `bin/check-specs.mjs` and `test/check-specs.test.ts`. Run `grep -rn "check-specs" --include=*.ts --include=*.mjs --include=*.json --include=*.md . | grep -v node_modules | grep -v "^./openspec/" | grep -v "^./backlog/"` at the repository root. Only the sample titles in `apps/desktop/tests/unit/stage-title.spec.ts` remain.
- [x] 6.2 Do not edit `openspec/specs/spec-checks/` by hand. The archive retires it (task 8.1).

## 7. Delete the check lines in the main specs (one commit, nothing else in it)

- [x] 7.1 At the repository root run `find openspec/specs -name spec.md -exec perl -ni -e 'print unless /^\s*- \*\*Verified by:\*\*/' {} +`. Touch nothing under `openspec/changes/`.
- [x] 7.2 Check: `! grep -rqE '^[[:space:]]*- \*\*Verified by:\*\*' openspec/specs` exits 0. `git diff --numstat -- openspec/specs` shows only deletions. `openspec validate --specs --strict` reports the same failures as before the deletion. `pnpm exec prettier --check "openspec/specs/**/*.md"` reports no file it did not report before.
- [x] 7.3 Commit with the message "openspec: remove Verified by lines from the main specs", and push.

## 8. Archive (only when the lead says so)

- [ ] 8.1 Run `openspec archive move-scenario-checks-to-tasks -y`. It copies this change's MODIFIED blocks, with their `Verified by` lines, into `openspec/specs`, and deletes `openspec/specs/spec-checks/spec.md`. Run the command of task 7.1 again. Check that `! grep -rqE '^[[:space:]]*- \*\*Verified by:\*\*' openspec/specs` exits 0 and that `openspec/specs/spec-checks` does not exist. Commit the archive and the deletion together as one commit, and push. The monitor gate does not re-run this check, so this task is the only guard.

## Review fix round 1

All three findings are accepted. Paths are under `plugins/lifecycle/` unless they start with `openspec/`.

- [x] R1.1 Finding 1 (BLOCKING rule 2): the fingerprint squashes whitespace in the `## Scenario checks` section, but indentation decides whether a line is a mapping. A whitespace-only edit can then change the command a scenario runs while the fingerprint stays the same. The designer's spike (`/tmp/spike-305-16-fix`) confirmed it: the fingerprint was equal, and the active command went from `npm test -- two` to `true`. The fix is to hash the parsed mappings instead of the section text.
  - Test first, in `test/gates.test.ts`, extend "build fails when a mapped check command changed after the design was approved" (keep the name). After the existing assertions, build a second case with `root2 = worktree(spec, tasksA)`. Here `spec` is `splitChecks({ a: twoChecks }).specs.a`. `tasksA` is the section below, and `INDENT` stands for four spaces at the start of the line:

    ```markdown
    ## Scenario checks

    ### a

    #### A

    - one: `npm test -- one`

    - two: `npm test -- two`

    INDENT- two: `true`
    ```

    `tasksB` is `tasksA` with the indentation swapped: `INDENT` moves from the `true` line to the `npm test -- two` line. Take `approved2 = specFingerprint(root2, "c1")`. Write `tasksB` to `openspec/changes/c1/tasks.md`. Assert `specFingerprint(root2, "c1") !== approved2`. Assert `buildToPr(root2, "c1", fake(pushed), approved2)` fails with a failure that matches `/specs changed after the design was approved/`. Before the fix, the fingerprints are equal.

  - Fix in `src/gates.ts`, `folderFingerprint`: replace the `checksSection` block with:

    ```text
    const checks = scenarioChecks(dir);
    if (checks.length > 0)
      hash.update(`tasks.md#scenario-checks\n${checks.map((c) => JSON.stringify([c.capability, c.requirement, c.scenario, c.command])).join("\n")}\n`);
    ```

    Import `scenarioChecks` from `./spec.ts`, and remove `checksSection` from the imports of `gates.ts`. `design-changes.ts` keeps using `checksSection` for the approved copy. Change the doc comment of `folderFingerprint` to: "Identifies every delta spec file, the review bar and the parsed scenario checks of a change folder, so a later edit to any of them is noticed."

  - The designer already edited `openspec/changes/move-scenario-checks-to-tasks/specs/build-gate/spec.md` (the requirement "The approved spec is pinned" and its scenario "A check is weakened after approval") and `design.md`. Commit those edits together with this fix.
  - Run `node --test "test/**/*.test.ts"` in `plugins/lifecycle`. All tests pass, including "the spec fingerprint ignores tasks.md outside its scenario checks", "the spec fingerprint ignores whitespace and blank lines" and the review-bar fingerprint test.
- [x] R1.2 Finding 2 (BLOCKING rule 3): the approval-summary assertions in `test/ask.test.ts`, "the approval request shows each scenario with the command tasks.md maps to it", only check that each command appears somewhere. This is a test-only fix. Replace the two `summary.includes("node --test hello")` and `summary.includes("node --test bye")` assertions with exact matches of the lines `designSummary` writes for each scenario:

  ```text
  assert.ok(summary.includes("- Hello  \n  `node --test hello`"));
  assert.ok(summary.includes("- Bye  \n  `node --test bye`"));
  ```

  Keep the `node --test old` assertion. With the commands swapped between the scenarios, the test now fails.

- [x] R1.3 Finding 3 (BLOCKING rule 3): the only archived monitor case runs when the ledger already lets it skip the command. So a monitor gate that reads no scenarios from an archived change still passes. This is a test-only fix. Add test "monitor runs the mapped check of an archived change when the code changed" to `test/gates.test.ts`, after "a check that passed on the same tree is not run again by the pr or monitor gate":
  - `const t = gitTask()`. `t.write("openspec/changes/x/specs/a/spec.md", oneScenario("grep -q ok src/a.ts"))` (`t.write` also writes `tasks.md`). `t.commit("spec")`.
  - Move the folder to `openspec/changes/archive/2026-01-01-x` with the same three steps as the neighbouring test: two `git mv` calls and a `mkdirSync`. Then `t.commit("archive")`.
  - `t.write("src/a.ts", "ok again\n")`, `t.commit("code")`, `t.pr.draft = false`. Assert `monitorEntry(t.root, t.exec, { change: "x" })` deep-equals `{ ok: true, failures: [] }`. Assert `t.runs` deep-equals `["grep -q ok src/a.ts"]`.
  - `t.write("src/a.ts", "broken\n")`, `t.commit("break")`. Assert `monitorEntry` gives `ok: false` with exactly one failure, and that it matches `/Scenario "still holds" fails/`.
  - With the reviewer's mutation (`monitorEntry` passes no scenarios for an archived change), both the `t.runs` assertion and the last assertion fail.

## Review fix round 2

The finding is accepted. Paths are under `plugins/lifecycle/` unless they start with `openspec/`.

- [x] R2.1 Finding 1 (BLOCKING rule 2): since round 1, the fingerprint compares each mapped command exactly. The amendment comparison in `src/design-changes.ts` still treats two scenario texts as equal when they match after squashing whitespace (`same`). Each scenario's outline text ends with its `- **Check:**` line. So a whitespace edit inside a quoted argument changes the fingerprint and the command's result, but `amendmentChanges` returns no `checked` scenario, and the card says "No requirement or scenario changed since you approved it". That breaks the requirement "The lead amends the contract in review": a scenario whose mapped check changed counts as changed, and its check runs before the card. The designer's spike in the task scratch folder (`round2/`) reproduced it, using `test "ready  now" = "ready  now"` before and `test "ready now" = "ready  now"` after. The fix: a check line counts as unchanged only when it is exactly equal. Everything else stays whitespace-insensitive.
  - Test first, in `test/design-changes.test.ts`, add the test "a whitespace change inside a mapped command marks its scenario as changed":
    - `root = mkdtempSync(join(tmpdir(), "lifecycle-check-ws-"))`. Write the same spec to `join(approvedCopyDir(root, "greeting"), "specs/greeting/spec.md")` and `join(changeDir(root, "greeting"), "specs/greeting/spec.md")`: `## ADDED Requirements`, `### Requirement: Greet`, `The system SHALL greet.`, then `#### Scenario: Ready` with the lines `- **WHEN** x` and `- **THEN** y`, separated by blank lines as usual. Import `approvedCopyDir` from `../src/design-changes.ts` and `changeDir` from `../src/gates.ts`.
    - Write `tasks.md` in both folders as `## Scenario checks`, `### greeting`, `#### Greet`, then the mapping line for `Ready`. The approved copy maps it to `test "ready  now" = "ready  now"`, with two spaces in both quoted strings. The change maps it to `test "ready now" = "ready  now"`, with one space in the first string.
    - Let `current = changeDir(root, "greeting")`. Assert `amendmentChanges(root, "greeting", current).checked.map((s) => s.name)` deep-equals `["Ready"]`.
    - Let `md = changesMarkdown(approvedCopyDir(root, "greeting"), current)`. Assert `md` contains `Changed scenario: Ready`. Assert it has a line that starts with optional spaces, then `-- **Check:** ` and contains `"ready  now" = "ready  now"`. Assert it has a line that starts with optional spaces, then `+- **Check:** ` and contains `"ready now" = "ready  now"`.
    - Then write the change's spec again with `- **WHEN** x` replaced by `- **WHEN**    x  `, and write its `tasks.md` again with the approved command. Assert `amendmentChanges(...).checked` is empty and `changesMarkdown(...)` equals `No requirement or scenario changed since you approved it.`
    - Before the fix, the first `checked` assertion fails: the list is empty.
  - Fix in `src/design-changes.ts`, right after `const same = ...`, add:

    ```text
    const CHECK_LINE = /^- \*\*Check:\*\* /;
    const checkLines = (text: string) => text.split("\n").filter((line) => CHECK_LINE.test(line));
    /** Like same, but check lines must match exactly: whitespace inside a command can change its result. */
    const sameText = (a: string, b: string) =>
      same(a, b) && checkLines(a).join("\n") === checkLines(b).join("\n");
    ```

    Then replace `same` with `sameText` in exactly three places: the two line comparisons in `diffBlock` (the `lcs[i]![j] = ...` line and the `if (i < a.length && j < b.length && ...)` line), and the scenario comparison in `compare` (`else if (!same(was.markdown, scenario.markdown))`). Leave every other `same` call as it is. `amendmentChanges` in `src/amend.ts` needs no change, because it reads the badges that `compare` sets.

  - The designer's spike ran `node --test` on `test/design-changes.test.ts`, `test/lifecycle-amend.test.ts`, `test/ask.test.ts`, `test/gates.test.ts` and `test/lifecycle-rework.test.ts` against a patched copy of `src/`: 78 of 78 passed. Run `node --test "test/**/*.test.ts"` in `plugins/lifecycle`, and then `pnpm check` at the repository root.
  - No contract change. The scenario texts and their `Verified by` commands stay the same. Commit `tasks.md` with the fix.
