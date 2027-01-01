## 0. Set up

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push.
- [x] 0.2 Run `pnpm install` at the repository root if it has no `node_modules`.

All paths below are under `plugins/lifecycle/`. Write the tests of each section first and see them fail.

## 1. The checklist items

- [x] 1.1 `test/gate-agent.test.ts`: add the test "both checklists reject scenarios that read as tests". For `design` and `amendment`, it takes the numbered items of `buildGatePrompt(kind, files)` as the test on redundant scenarios does, and asserts that both item texts of task 1.2 are among them, word for word. In the item texts, `<scenarios>` is "the scenarios that new-scenarios.md lists" for `design` and "the added or changed scenarios" for `amendment`.
- [x] 1.2 `src/gate-agent.ts`: add `const contractItems = (scenarios: string): string[]` above `CHECKLISTS`. It returns these two texts, with `<scenarios>` replaced by the argument. Do not change a word: the spike tested these texts.

  ```text
  None of <scenarios> reads as a test description instead of one behavioural case. A scenario fails this item when it sets up arbitrary fixture values, lists input variants one by one, asserts internal calls or code structure, or uses AND to add an unrelated case. An exact value that is itself a product or protocol rule passes, and so does an important edge case. Name the scenario in the reason.
  ```

  ```text
  None of <scenarios> is a regression test added for a bug fix in place of an amended rule. It fails this item when it replays how a bug happened and no requirement text states the corrected rule. Name the scenario in the reason.
  ```

- [x] 1.3 `src/gate-agent.ts`: end the `design` list with `...contractItems("the scenarios that new-scenarios.md lists")` and the `amendment` list with `...contractItems("the added or changed scenarios")`.

## 2. The list of new scenarios

- [x] 2.1 `test/lifecycle-rework.test.ts`: add the test "the design check judges only new and reworded scenarios". Use `setup` with a main spec `openspec/specs/greeting/spec.md` that has one requirement with the scenarios "Known user" and "Leaving". The change has the same requirement under `## MODIFIED Requirements` with "Known user" (same text, different line breaks and spaces), "Leaving" (one word changed) and a new scenario "Returning". Each scenario of the change has a `Verified by` line, as in the other fixtures of the file. Call `set_stage` with stage build. Take the text after `=== new-scenarios.md ===` in the design prompt from `h.prompts`. Assert that it contains "Leaving" and "Returning" and does not contain "Known user".
- [x] 2.2 `src/design-changes.ts`: add `export function newScenariosFile(root: string, changeFolder: string): GateFile`, with `GateFile` imported as a type from `./gate-agent.ts`:
  - The key of a scenario is `squash` of its title and its markdown without the lines that match `CHECK_LINE`.
  - The known keys are those of every scenario in `specOutline(join(root, "openspec"))`, which reads the main specs.
  - For each scenario in `specOutline(changeFolder)` whose key is not known, and whose requirement does not have the badge "Removed", write the line `- specs/<group title>/spec.md, requirement "<item title>", scenario "<detail title>"`.
  - The path is `new-scenarios.md`. The content is the line "The scenarios that are new or reworded in this change. Every other scenario is old text that the change carries along.", a blank line, and the lines above, or `(none)` when there are none.
- [x] 2.3 `extensions/lifecycle.ts`, `set_stage` into build: pass `[...readTree(shownDir, snapshot), newScenariosFile(root, shownDir)]` to the design check. `root` is the worktree, because the snapshot holds only the change.

## 3. The amendment check

- [x] 3.1 `test/lifecycle-amend.test.ts`: move the assertions on `prompt` out of "a failed amendment check shows no card and gives the lead its findings" into a new test "the amendment check sees the approved contract and asks about scope, weaker checks and test descriptions". It makes the same amendment, and it also asserts that the prompt contains "None of the added or changed scenarios reads as a test description".

## 4. The designer's instructions

- [x] 4.1 `test/prompts.test.ts`:
  - Add the test "the designer writes specs as concise behavioural contracts". It uses `hasLines` on `designer.md` with every line of task 4.2 except the last one.
  - In "the designer writes a minimum viable contract in simplified technical English", replace the expected "Write the minimum viable contract" line with the last line of task 4.2 and the line of task 4.2 that starts "  - Prefer the smallest specification". Keep the test name and the other assertions.
- [x] 4.2 `prompts/designer.md`: replace the line that starts "- Write the minimum viable contract." with these lines:

  ```text
  - Write OpenSpec specifications as durable, concise behavioural contracts, not as descriptions of automated tests:
    - Each requirement should describe one observable behaviour.
    - Each scenario should cover one coherent behavioural case, not one sentence of a prompt. Merge scenarios that check the same behaviour.
    - Use AND only to extend the preceding condition, action or outcome, not to append unrelated test cases.
    - Avoid arbitrary test fixture values, exhaustive input permutations, internal call assertions and test execution commands.
    - Include exact numerical limits only when they represent meaningful product or protocol constraints.
    - Define shared constraints centrally rather than repeating them across scenarios.
    - Preserve important edge cases without reproducing the mechanics of their automated tests.
    - Prefer the smallest specification that unambiguously captures the intended behaviour. Add no scenario for behaviour that already exists and is already covered, or for a guard nobody asked for.
    - When fixing a bug, amend the underlying behavioural contract rather than mechanically appending a regression test description.
  - Give each behaviour one test, not a unit test plus a thread-level test of the same rule.
  ```

## 5. Finish

- [x] 5.1 Run `pnpm test` in `plugins/lifecycle`, then `pnpm check` at the repository root. Fix what this change broke.
- [x] 5.2 Only when the lead says so: run `openspec archive concise-behaviour-specs -y`, commit and push.

## Scenario checks

### design-gate

#### The design check rejects scenarios that read as tests

- The check asks about test descriptions: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gate-agent.test.ts "both checklists reject scenarios that read as tests"`
- A change carries old scenarios along: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-rework.test.ts "the design check judges only new and reworded scenarios"`

### contract-amendments

#### An independent check judges the amendment before the card

- A failed amendment check shows no card: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-amend.test.ts "a failed amendment check shows no card and gives the lead its findings"`
- The check judges the amendment against the approved contract: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-amend.test.ts "the amendment check sees the approved contract and asks about scope, weaker checks and test descriptions"`

### role-instructions

#### The designer writes specs as concise behavioural contracts

- The writing rules in the designer's instructions: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer writes specs as concise behavioural contracts"`

#### The designer writes a minimum contract in simplified technical English

- The writing rules in the designer's instructions: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer writes a minimum viable contract in simplified technical English"`

#### The prompts and checklists put scenario checks in tasks.md

- Rule 2, the role lines and the checklists name the mapping: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the prompts and gate checklists put scenario checks in tasks.md and none mentions Verified by"`

## Review fix round 1

No scenario, check command or requirement changes.

- [x] R1.1 Accepted, blocking rule 1 (a run reproduces it): `newScenariosFile` lists unchanged scenarios as new when the main spec still holds the old `- **Verified by:**` line. The scenario key drops the `Check:` line of the change but keeps the old line of the main spec, so the keys differ. In this repository this hits all 52 scenarios with the old line, in 10 main specs. Do these steps in order:
  1. Test: `plugins/lifecycle/test/lifecycle-rework.test.ts`, "the design check judges only new and reworded scenarios". In the value of `"openspec/specs/greeting/spec.md"`, remove the `noChecks(` call around the template string, so the main spec keeps its `Verified by` lines. Change nothing else in the test. Keep the `noChecks` helper, because other tests use it. Run the test. It must fail on `assert.ok(!list.includes("Known user"))`, because "Known user" is unchanged but listed.
  2. Fix: `plugins/lifecycle/src/design-changes.ts`. The main spec `role-instructions` says that no file under `plugins/lifecycle/src` contains the text "Verified by", so the code must not name the old label. Remove the constant `ANY_CHECK_LINE` and its comment if they are in the worktree from the first version of this plan. Put these lines directly above the comment of `newScenariosFile`:

     ```ts
     /** A check line in any format: a bold label, then only a command. Main specs can hold an older label. */
     const LABELLED_COMMAND = /^- \*\*[^*]+:\*\* `.+`\s*$/;
     ```

     In `newScenariosFile`, the filter of `key` is `!LABELLED_COMMAND.test(l)`. Do not change `CHECK_LINE`: `checkLines` and `sameText` compare the generated `Check:` lines with it.
  3. Do not change `plugins/lifecycle/test/prompts.test.ts`.
  4. Run `node_modules/.bin/prettier --write plugins/lifecycle/src/design-changes.ts` at the repository root.
  5. Run `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-rework.test.ts "the design check judges only new and reworded scenarios"`. It must pass. Then run `pnpm test` in `plugins/lifecycle`. All tests must pass.
  6. Commit the fix, the test and this section together, and push.

## Review fix round 2

Contract change: the `role-instructions` scenario "Rule 2, the role lines and the checklists name the mapping" is reworded, and its requirement is corrected on what the amendment checklist asks. Its check command stays the same. The spec, `proposal.md`, `design.md` and the `## Scenario checks` section are already edited.

- [x] R2.1 Accepted, blocking rule 1 (a run reproduces it): `LABELLED_COMMAND` in `newScenariosFile` drops every step that is a bold label and a code span. A change to such a step, for example an exact response body, is then not listed as reworded. The fix recognises a check exactly: the check that `specOutline` adds is only ever the last line of a scenario of the change, and the old check line has the label "Verified by". Every other line counts. Do these steps in order:
  1. Test: `plugins/lifecycle/test/lifecycle-rework.test.ts`, "the design check judges only new and reworded scenarios".
     - In the main spec `openspec/specs/greeting/spec.md`, add these lines after the scenario "Leaving":

       ```ts
       scenario("Reply", "- **WHEN** Ann asks\n- **Body:** `hello`"),
       scenario("Receipt", "- **WHEN** Ann pays\n- **Check:** `paid`"),
       ```

     - In the change's spec, add these lines after the scenario "Leaving":

       ```ts
       scenario("Reply", "- **WHEN** Ann asks\n- **Body:** `hello 42`"),
       scenario("Receipt", "- **WHEN** Ann pays\n- **Check:** `paid 42`"),
       ```

     - Replace the last three assertions, on "Leaving", "Returning" and "Known user", with:

       ```ts
       assert.deepEqual(
         [...list.matchAll(/scenario "(.+)"$/gm)].map((match) => match[1]),
         ["Leaving", "Reply", "Receipt", "Returning"],
       );
       ```

     - Run the test. It must fail, because "Reply" and "Receipt" are missing from the list.
  2. Fix: `plugins/lifecycle/src/design-changes.ts`. Remove `LABELLED_COMMAND` with its comment, and the whole function `newScenariosFile` with its comment. Put this in their place. Do not change `CHECK_LINE`, `checkLines` or `sameText`.

     ```ts
     /** The check line that scenarios held before checks moved to tasks.md. Main specs can still have it. */
     const OLD_CHECK_LINE = /^\s*- \*\*Verified by:\*\* `.+`\s*$/;
     const scenarioKey = (title: string, lines: string[]) =>
       squash([title, ...lines.filter((line) => !OLD_CHECK_LINE.test(line))].join("\n"));

     /** The design check judges only these; a MODIFIED requirement also repeats its old scenarios. */
     export function newScenariosFile(root: string, changeFolder: string): GateFile {
       const known = new Set(
         specOutline(join(root, "openspec")).groups.flatMap((group) =>
           group.items.flatMap((item) =>
             item.details.map((detail) => scenarioKey(detail.title, detail.markdown.split("\n"))),
           ),
         ),
       );
       const listed = specOutline(changeFolder).groups.flatMap((group) =>
         group.items
           .filter((item) => item.badge !== "Removed")
           .flatMap((item) =>
             item.details
               .filter((detail) => {
                 const lines = detail.markdown.split("\n");
                 // specOutline ends a scenario with the check from tasks.md; that line is not spec text.
                 if (CHECK_LINE.test(lines[lines.length - 1]!)) lines.pop();
                 return !known.has(scenarioKey(detail.title, lines));
               })
               .map(
                 (detail) =>
                   `- specs/${group.title}/spec.md, requirement "${item.title}", scenario "${detail.title}"`,
               ),
           ),
       );
       return {
         path: "new-scenarios.md",
         content: `The scenarios that are new or reworded in this change. Every other scenario is old text that the change carries along.\n\n${listed.join("\n") || "(none)"}`,
       };
     }
     ```

  3. Test: `plugins/lifecycle/test/prompts.test.ts`, "the prompts and gate checklists put scenario checks in tasks.md and none mentions Verified by". Keep its name. Replace everything from `const root = new URL("../", import.meta.url);` to the end of the test body with the code below. Then remove the import of `fileURLToPath`, which nothing else uses.

     ```ts
       const prompts = new URL("../prompts/", import.meta.url);
       for (const file of readdirSync(prompts))
         assert.ok(
           !readFileSync(new URL(file, prompts), "utf8").includes("Verified by"),
           `${file} mentions Verified by`,
         );
       for (const kind of ["design", "scope", "amendment"] as const)
         assert.ok(!buildGatePrompt(kind, []).includes("Verified by"), `${kind} mentions Verified by`);
     ```

  4. Run `node_modules/.bin/prettier --write` at the repository root on the three files.
  5. Run `pnpm test` in `plugins/lifecycle`, then `env -u PI_GUI_PROCESS_ROLE pnpm check` at the repository root. Both must pass.
  6. Commit the code, the tests and all edits under `openspec/changes/concise-behaviour-specs/` together, and push.
