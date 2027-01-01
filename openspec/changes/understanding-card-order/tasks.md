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
