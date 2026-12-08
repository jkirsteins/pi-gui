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
