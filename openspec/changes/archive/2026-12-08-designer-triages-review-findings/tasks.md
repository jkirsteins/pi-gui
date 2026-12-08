# Tasks

The exact prompt text is in `design.md`, Decision 5. Use it as written. Run each named test with `node plugins/lifecycle/bin/check.mjs <test file> "<test name>"`. In `prompts.test.ts`, use the existing helpers `read(name)` and `section(text, heading)`. A "line" below is one line of the text, found with `split("\n")`.

## 1. Guard: approved specs are frozen for the designer

- [ ] 1.1 In `plugins/lifecycle/test/guard.test.ts`, write "after approval the designer may not edit the change's specs but may write a fix plan". Loop over all seven stages.
  - `/repo/wt/openspec/changes/x/specs/a/spec.md` with role `"designer"` is `true` at discuss and design, and `false` at build, pr, review, monitor and done.
  - From build to done, with role `"designer"`, these are `true`: `openspec/changes/x/tasks.md`, `openspec/changes/x/design.md`, `openspec/changes/archive/2026-01-01-x/specs/a/spec.md`, and `planPath(root)` with kind `"plan"`.
  - At review, `openspec/changes/x/specs/a/spec.md` is `true` for `"implementer"`, `"reviewer"`, `"babysitter"` and `undefined`.
  - Run it and see it fail.
- [ ] 1.2 In `plugins/lifecycle/src/guard.ts`, add and export `isChangeSpec(rel: string): boolean`, as in design.md, Decision 3. In `editAllowed`, inside the `role === "designer"` branch, after the plan file check and before the `return outside || ...` line, add: `if (stage !== "discuss" && stage !== "design" && isChangeSpec(rel)) return false;`. Add one clause to the comment above `editAllowed`: after approval, the designer may not edit the change's delta specs.
- [ ] 1.3 In `plugins/lifecycle/extensions/lifecycle.ts`, in the edit guard's `reason`, add a case before the `role === "designer"` case. When `role === "designer"` and `isChangeSpec(rel)` is true, the reason is the exact text in design.md, Decision 3. Import `isChangeSpec` from `../src/guard.ts`.
- [ ] 1.4 Run 1.1, the whole of `guard.test.ts` and the whole of `role-guard.test.ts`. All pass. Commit and push.

## 2. Lead instructions

- [ ] 2.1 In `plugins/lifecycle/test/prompts.test.ts`, write these tests. Each uses `const review = section(read("lead.md"), "Review")`. Run them and see them fail.
  - "the lead sends blocking findings through the designer and points the implementer at its plan": `review` contains `Blocking findings go to the designer first, never straight to the implementer`, `word for word, with the fix round number`, ``existing designer thread with `send_message_to_thread` ``, `Send the implementer the findings the designer accepted`, `` `Review fix round <N>` ``, `Add no design choices of your own`, `If the designer accepted no finding, skip the implementer`, `At most 2 fix rounds, and each round goes through the designer` and `Never lower the bar`. `read("lead.md")` does not contain `Blocking findings go to the implementer`.
  - "the lead sends refuted findings to the reviewer and kept ones to the user": `review` contains `designer's reasons for every refuted finding`, `withdraws each refuted finding or keeps it open`, `keeps after the designer refuted it goes to the user`, `the designer's reasons and the reviewer's answer`, `You do not decide it`, `If the user wants it fixed, it goes to the designer`, `send the user's words to the reviewer` and `Never drop a finding silently`.
- [ ] 2.2 Edit the Review section of `plugins/lifecycle/prompts/lead.md` as in design.md, Decision 5. Run the two new tests and the whole of `prompts.test.ts`. All pass. Commit and push.

## 3. Designer instructions

- [ ] 3.1 In `prompts.test.ts`, write these tests. Run them and see them fail.
  - "the designer checks each review finding and writes a decision-complete fix plan": use `const triage = section(read("designer.md"), "Review findings")`. `triage` contains `claim to check, not an order`, `Reproduce it when you can`, `Do not agree without checking`, `Do not dismiss a finding you have not checked`, `Refute a finding only with evidence`, `the command you ran and its result`, `simpler design that removes the problem instead of patching it`, `Check that a fix is needed at all`, `decision-complete fix plan`, `never seen the code`, `the files and functions to change`, `the names and signatures`, `the test that proves the fix` and `Leave no choice open`. One line contains `` `## Review fix round <N>` ``, `` `tasks.md` ``, `in a Plan task, at the end of the plan file` and `Do not change earlier sections`. Another line contains `` `send_message_to_thread` ``, `accepted or refuted` and `the section to point the implementer at`.
  - "the designer writes a minimum viable contract in simplified technical English": one line of `read("designer.md")` contains `minimum viable contract`, `fewest requirements and scenarios`, `one scenario per behaviour, not one per sentence of a prompt`, `Merge scenarios that check the same behaviour`, `already exists and is already covered`, `a guard nobody asked for` and `one test, not a unit test plus a thread-level test`. Another line of `read("designer.md")` contains `simplified technical English`, `the proposal`, `the design`, `the tasks`, `the specs and their scenarios`, `the plan file`, `short sentences`, `common words`, `one idea per sentence`, `active voice`, `em dashes` and `standard keyboard`. The file does not match `/\u2014/` (the em dash character).
- [ ] 3.2 Edit `plugins/lifecycle/prompts/designer.md` as in design.md, Decision 5: insert the two writing rule bullets and add the "Review findings" section. Run the two new tests and the whole of `prompts.test.ts`. All pass. Commit and push.

## 4. A fix that changes a scenario

- [ ] 4.1 In `prompts.test.ts`, write "a review fix that changes a scenario goes back through design". Run it after groups 2 and 3; it must pass.
  - In `section(read("lead.md"), "Review")`, find the line that contains `fix changes what a scenario says`. In that line, `stage: "design"`, `stage: "build"`, `stage: "pr"` and `stage: "review"` are all found, at strictly increasing indexes. The line contains `same fix round`.
  - In `section(read("designer.md"), "Review findings")`, find the line that contains `fix changes what a scenario says`. It contains `do not edit the specs`, `Report the scenario and its new wording` and `back to design`.
  - To see it fail, swap `stage: "pr"` and `stage: "review"` in that line of `lead.md`, run the test, then undo the swap. Commit and push.

## 5. Reviewer and implementer instructions

- [ ] 5.1 In `prompts.test.ts`, write these tests. Run them and see them fail.
  - "the reviewer withdraws or keeps a refuted finding in its second pass": `const text = read("reviewer.md"); const second = text.slice(text.indexOf("Second pass"));`. `second` contains `For a finding the designer refuted, check the designer's reasons against the code`, ``mark it `[x]` and append ` -- Withdrawn: ``, ``leave it `[ ]` and append ` -- Kept: ``, `Withdraw only when the reasons show the finding was wrong, never to finish sooner`, `When the lead passes on the user's decision to close a finding you kept` and `` ` -- Closed by the user: ``.
  - "the implementer follows the designer's review fix plan": one line of `read("implementer.md")` contains `Review fixes follow the designer's plan`, `` `Review fix round <N>` ``, `Fix one finding at a time, and write its test first`, `Do not choose another approach`, `report the problem to the lead` and ``commit `tasks.md` with the fix``.
- [ ] 5.2 Edit `plugins/lifecycle/prompts/reviewer.md` and `plugins/lifecycle/prompts/implementer.md` as in design.md, Decision 5. Run the two new tests and the whole of `prompts.test.ts`. All pass. Commit and push.

## 6. Finish

- [ ] 6.1 Run every "Verified by" command of this change. Run the whole of `prompts.test.ts`, `guard.test.ts` and `role-guard.test.ts`. Run the baseline checks from `docs/ci-baseline.md`. Check that no edited prompt contains an em dash. Commit and push.

## Review fix round 1

Findings come from `.pi/task/review-log.md` at head `938e83ee`. Do R1.1 to R1.4 in order. No scenario in the specs changes.

- [x] R1.1 Findings 1 and 2: fix the lead's Review bullets and the reviewer's second pass.
  - In `plugins/lifecycle/prompts/lead.md`, Review section, there are three bullets in a row today. They start with "- Send the implementer the findings the designer accepted", "- If the designer reports that a fix changes what a scenario says" and "- Then ask the same reviewer thread for a second pass". Replace those three bullets with these three lines, in this order. The contract bullet now comes first, so no fix is sent before the user approves a changed contract.

    ```
    - If the designer reports that a fix changes what a scenario says (in a Plan task, what the approved plan does), the approved contract must change before any fix is built. Call `set_stage` with `stage: "design"` and tell the designer to change the contract. Send the implementer the fixes only after the user approves the changed contract with `set_stage` with `stage: "build"`. When the implementer reports, call `set_stage` with `stage: "pr"` and then `stage: "review"` before the second pass. This stays the same fix round.
    - Send the implementer the findings the designer accepted, and point it at the `Review fix round <N>` section. Add no design choices of your own. If the designer accepted no finding, skip the implementer.
    - Then ask the same reviewer thread for a second pass. It confirms each fixed finding is closed and marks it `[x]`. It may raise new findings only on the lines the fix touched. Give it the designer's reasons for every refuted finding. The reviewer withdraws each refuted finding or keeps it open.
    ```

  - In `plugins/lifecycle/prompts/reviewer.md`, in the paragraph that starts with "Second pass, only when the lead asks:", replace "Look only at the lines the fix touched. You may raise a new finding only on those lines." with "To judge a fix, look only at the lines it touched. To judge a refuted finding, read the code that the finding and the designer's reasons name. You may raise a new finding only on the lines the fix touched."
  - Do not change any other line of either file. The tests for these lines come in R1.2.
- [x] R1.2 Findings 1, 2 and 4 to 9: make every prompt test of this change check whole lines.
  - In `plugins/lifecycle/test/prompts.test.ts`, delete the helpers `containsAll` and `lineWith`. Add this helper in their place:

    ```ts
    function hasLines(text: string, lines: string[]) {
      const all = text.split("\n");
      for (const l of lines) assert.ok(all.includes(l), `missing line: ${l.slice(0, 80)}`);
    }
    ```

  - Rewrite the bodies of the seven tests below. Keep their names. Each test calls `hasLines(<text>, [<lines>])`. Each expected line is the full text of the line that starts with the given words, copied character for character from the prompt after R1.1, as a double-quoted string literal. Each start below matches exactly one line.
    - "the lead sends blocking findings through the designer and points the implementer at its plan": text `section(read("lead.md"), "Review")`; the lines that start with "- Blocking findings go to the designer first", "- Send the implementer the findings the designer accepted" and "- At most 2 fix rounds". Keep the existing check that `read("lead.md")` does not contain "Blocking findings go to the implementer".
    - "the lead sends refuted findings to the reviewer and kept ones to the user": text `section(read("lead.md"), "Review")`; the lines that start with "- Then ask the same reviewer thread for a second pass" and "- A finding the reviewer keeps after the designer refuted it".
    - "the designer checks each review finding and writes a decision-complete fix plan": text `section(read("designer.md"), "Review findings")`; the lines that start with "- Treat each finding as a claim", "- Refute a finding only with evidence", "- For each finding you accept", "- Write a decision-complete fix plan", "- Write the plans in a section" and "- Report to the lead with".
    - "a review fix that changes a scenario goes back through design": two calls. First, text `section(read("lead.md"), "Review")` and the line that starts with "- If the designer reports that a fix changes what a scenario says". Second, text `section(read("designer.md"), "Review findings")` and the line that starts with "- If a fix changes what a scenario says". Delete the old stage-order checks. The whole line already fixes the order.
    - "the reviewer withdraws or keeps a refuted finding in its second pass": text `read("reviewer.md").slice(read("reviewer.md").indexOf("Second pass"))`; the lines that start with "Second pass, only when the lead asks:", "- For a finding the designer refuted" and "- When the lead passes on the user's decision".
    - "the implementer follows the designer's review fix plan": text `read("implementer.md")`; the line that starts with "- Review fixes follow the designer's plan".
    - "the designer writes a minimum viable contract in simplified technical English": text `read("designer.md")`; the lines that start with "- Write the minimum viable contract." and "- Write everything you produce in simplified technical English". Keep the check that `read("designer.md")` does not match `/\u2014/` (the em dash).
  - Why this and not more keywords: a keyword set still passes when a word around the keywords changes, such as "every" to "only the most severe", or "end" to "start". A whole-line check fails on any change to the instruction. The test now pins the exact text that this change approved.
  - Run `npx prettier --write plugins/lifecycle/test/prompts.test.ts`.
  - Prove it. Make each change below in `plugins/lifecycle/prompts/` and run the named test. It must exit 1. Undo the change before the next one.
    - lead.md: "Send the implementer the fixes only after the user approves the changed contract" -> "Send the implementer the fixes now, even if the user refuses the changed contract". Test: "a review fix that changes a scenario goes back through design".
    - lead.md: "Send every BLOCKING line word for word" -> "Send only the most severe BLOCKING line word for word". Test: "the lead sends blocking findings through the designer and points the implementer at its plan".
    - lead.md: "Give it the designer's reasons for every refuted finding." -> "Withhold the designer's reasons for every refuted finding." Test: "the lead sends refuted findings to the reviewer and kept ones to the user".
    - designer.md: "at the end of the change's `tasks.md`" -> "at the start of the change's `tasks.md`". Test: "the designer checks each review finding and writes a decision-complete fix plan".
    - reviewer.md: "finding you kept, mark it `[x]` and append" -> "finding you kept, leave it `[ ]` and append". Test: "the reviewer withdraws or keeps a refuted finding in its second pass".
    - implementer.md: "section your brief names" -> "section you choose". Test: "the implementer follows the designer's review fix plan".
    - designer.md: "Never use em dashes, and use only characters you can type on a standard keyboard." -> "You may use em dashes and any characters, not only those on a standard keyboard." Test: "the designer writes a minimum viable contract in simplified technical English".
  - Run the whole of `prompts.test.ts`. All tests pass. Commit R1.1 and R1.2 together and push.
- [x] R1.3 Finding 3: the spec freeze ignores letter case.
  - In `plugins/lifecycle/src/guard.ts`, in `isChangeSpec`, change `const parts = rel.split(sep);` to `const parts = rel.toLowerCase().split(sep);`. Change nothing else. The refusal reason in `plugins/lifecycle/extensions/lifecycle.ts` already calls `isChangeSpec`, so it follows.
  - In `plugins/lifecycle/test/guard.test.ts`, in the test "after approval the designer may not edit the change's specs but may write a fix plan", inside the loop and after the `planPath` check, add: `assert.equal(editAllowed(stage, "/repo/wt/openspec/CHANGES/x/SPECS/a/spec.md", root, "designer"), false, stage);`. Run `npx prettier --write plugins/lifecycle/test/guard.test.ts`.
  - Run the test before the `guard.ts` change: it fails at build. Run it after: it passes. Run the whole of `guard.test.ts` and `role-guard.test.ts`. All pass. Commit and push.
- [x] R1.4 Run every "Verified by" command of this change and the baseline checks from `docs/ci-baseline.md`. All pass. Tick R1.1 to R1.4 in this section, commit `tasks.md` and push.

Refuted:

- Finding 10 (`guard.test.ts:132`, the freeze is not tested with `kind: "plan"`): refuted. Only a Spec task has approved delta specs. In `set_stage`, `approvedSpec` is set only when the task has a `change`, and a Plan task cannot have one ("A Plan task has no OpenSpec change, so "change" is not accepted"). The scenario's WHEN names no kind, and the test's default (no kind) is a Spec task. So the check matches the scenario. A Plan task has nothing approved under `openspec/changes/`, so a freeze test for it would pin a guard nobody asked for.
