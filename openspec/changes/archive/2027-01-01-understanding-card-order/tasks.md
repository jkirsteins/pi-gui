## 1. Tests first

- [x] 1.1 In `plugins/lifecycle/test/prompts.test.ts`, change "the lead writes an understanding summary and the user confirms it on a card". Compare the line above the template and the whole four-backtick block with the exact text from the spec. Keep the checks for the card phrases, the Design section and `workflow-lead.md`. Assert that `lead.md` does not contain the three old titles. Remove the `between` helper, the phrases that the block comparison now covers, and the "Why:" assertion. See it fail.
- [x] 1.2 In the same file, change "under MVP scope" to "under Proposed solution" in "a side remark of the user gets no requirement, scenario or check". See it fail.

## 2. The instructions

- [x] 2.1 In `plugins/lifecycle/prompts/lead.md`, make the three edits in Decisions 1, 2 and 3 of `design.md`. Copy the text word for word. See both tests pass.

## 3. Finish

- [x] 3.1 Run `node plugins/lifecycle/bin/test.mjs plugins/lifecycle/test/prompts.test.ts` and `pnpm check`. Commit and push. `pnpm check` passed in CI on 5e1b0e6e9. The local run stopped on a 60 s spawnSync timeout in `scripts/test-entrypoints.test.mjs` on an overloaded Mac.

## Scenario checks

### role-instructions

#### The lead's prompts describe the understanding summary

- Lead and workflow lead prompts describe the summary and its card: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead writes an understanding summary and the user confirms it on a card"`
  (about 2 s)

#### A side remark of the user gets no contract of its own

- The lead's and the designer's instructions hold the rule: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "a side remark of the user gets no requirement, scenario or check"`
  (about 2 s)

## Review fix round 1

- [x] R1.1 Accepted under Rule 3 (a check misses a failure the review bar covers): the template check does not read the rest of the closing fence line, so it passes when the block is not closed. Change only the test "the lead writes an understanding summary and the user confirms it on a card" in `plugins/lifecycle/test/prompts.test.ts`:
  1. Replace the line that starts with `const end =` with this line:

     ```ts
     const end = discuss.indexOf("\n````\n", discuss.indexOf("\n````\n", start) + 1) + 6;
     ```

  2. In the expected array, add the line `"",` after the last `"````",`, just before `].join("\n"),`. The compared text then ends with the newline after the closing fence.
  3. Prove it. Add ` not a closing fence` after the closing four backticks in `plugins/lifecycle/prompts/lead.md` and run the first command in `## Scenario checks`. It must exit 1. Before the fix it exits 0. Undo that edit in `lead.md` and run the command again. It must exit 0.
  4. Commit the test and this file together, and push.
