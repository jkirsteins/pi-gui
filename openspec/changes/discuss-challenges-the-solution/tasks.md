## 1. Lead instructions

- [x] 1.1 In `plugins/lifecycle/test/prompts.test.ts`, add the test "the lead challenges the named solution before any detail question". Check each phrase and the order from the scenario "The Discuss section holds the challenge". It fails on the current text.
- [x] 1.2 In the test "the lead narrows the request, checks simpler options and cuts it to an MVP", remove the phrases "simpler path" and "as your own call", and assert that the section does not contain "simpler path".
- [x] 1.3 In the test "the lead writes an understanding summary and the user confirms it on a card", add the checks for the Problem and Simpler options sections from the scenario.
- [x] 1.4 Change `plugins/lifecycle/prompts/lead.md` to the exact text in `design.md`, parts A and B. Run the three scenario commands, then the whole `prompts.test.ts`.

## 2. New project instructions

- [x] 2.1 In `apps/desktop/tests/unit/bootstrap-instructions.spec.ts`, add the test "the bootstrap instructions challenge the solution before the stack" from its scenario. It fails on the current text.
- [x] 2.2 Change `apps/desktop/electron/extensions/project-bootstrap-prompt.ts` to the exact text in `design.md`, part C. Run the whole spec file.

## Review fix round 1

All five findings are accepted. For each test change, apply the reviewer's mutation to the prompt file, see the test fail, and undo the mutation.

- [x] R1.1 (lead.md:9, delegated question) First add the new phrases to the tests: the ordered list of R1.2 and "because the user asked for the named solution" in the challenge test, and "You can still pick <that>" in the summary test. See both fail. Then change `plugins/lifecycle/prompts/lead.md` to the exact text in `design.md`, parts A and B: the bullets "When the cheaper one meets the need" and "Judge an alternative", and the new first line under "Simpler options considered". Do not change `workflow-lead.md`, `lifecycle.ts` or `decisions.ts`.
- [x] R1.2 (prompts.test.ts:1071, order and trigger) In "the lead challenges the named solution before any detail question", replace the order check with one loop over the ordered list in the scenario "The Discuss section holds the challenge". Find each phrase with `indexOf(phrase, previous + 1)` and fail when it is missing. Remove these phrases from the plain list. Mutations: move the "When the cheaper one meets the need" bullet below "Ask about 5 questions at most"; change it to "does not meet the need".
- [x] R1.3 (prompts.test.ts:1053, old rule) In "the lead narrows the request, checks simpler options and cuts it to an MVP", assert that the Discuss section does not contain "as your own call". Mutation: put back "Say which path you recommend and why, as your own call."
- [x] R1.4 (prompts.test.ts:1109, comparison points) In "the lead writes an understanding summary and the user confirms it on a card", replace the first two phrases of the options loop with the full lines from the scenario: "The solution the user named: its code, its setup and admin work, and who can use it" and "The cheapest different solution: the same three points". Mutation: delete both clauses after the colons.
- [x] R1.5 (bootstrap-instructions.spec.ts:71, order and condition) In "the bootstrap instructions challenge the solution before the stack", use the same ordered loop with the list in the scenario "The challenge comes first in the interview". Remove these phrases from the plain list. Mutations: move all but the opening sentence below the goal item; change the condition to "does not meet the need". The bootstrap text does not change.
- [x] R1.6 Run the four scenario commands, the whole `prompts.test.ts` and the whole `bootstrap-instructions.spec.ts`. Commit the edits in `openspec/changes/discuss-challenges-the-solution/` with the fix.

## Review fix round 2

Both findings are accepted under blocking rule 3. Checks on phrases keep leaving gaps, so the tests now compare the whole approved text. The prompt files do not change. Copy the expected text from the scenarios into the tests as literals. Do not read it from `openspec/` or from the prompt file. For each mutation: change the prompt file, see the test fail, undo the change.

- [x] R2.1 (prompts.test.ts:1073, rule 3) In "the lead challenges the named solution before any detail question", replace both phrase loops with one assertion: the Discuss section starts with `## Discuss`, an empty line, and then the four bullets of the scenario "The Discuss section holds the challenge", joined with line breaks and followed by a line break. Mutations: "and pass your decision" to "without passing your decision"; "because the user has not seen the question" to "but only when the user has already seen who decided"; the "When the cheaper one meets the need" bullet moved below "Ask about 5 questions at most"; "meets the need" to "does not meet the need".
- [x] R2.2 (prompts.test.ts:1119, rule 3) In "the lead writes an understanding summary and the user confirms it on a card", replace the "The need:" check and the options loop with two `assert.equal` calls on the existing `between` helper. The text from "**Problem**" to "**Requirements**", and from "**Simpler options considered**" to "**MVP scope**", equals the block in the scenario plus the empty line after it. Mutations: remove "I chose <this> over <that>."; delete the comparison points after the colons.
- [x] R2.3 (bootstrap-instructions.spec.ts, same kind of gap) In "the bootstrap instructions challenge the solution before the stack", replace both phrase loops with one `toContain` of `## 1. Interview first`, an empty line and the block in the scenario "The challenge comes first in the interview". Mutations: "accept it and move on" to "ask again"; the condition changed to "does not meet the need".
- [x] R2.4 Run the four scenario commands, the whole `prompts.test.ts` and the whole `bootstrap-instructions.spec.ts`. Commit the edits in `openspec/changes/discuss-challenges-the-solution/` with the fix.
