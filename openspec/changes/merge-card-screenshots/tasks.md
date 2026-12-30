# Tasks

Paths are under `plugins/lifecycle/`. Write each test first and see it fail.

## 1. Summary limit

- [x] 1.1 In `test/lifecycle-merge-card.test.ts`, write the test `screenshots in the summary do not count toward its limit and reach the merge card unchanged`. Use `setUp({ state: { summary: "old" } })`, `t.setStage` and `t.fire("agent_settled")`.
- [x] 1.2 In `extensions/lifecycle.ts`, add `MARKDOWN_IMAGE` next to `SUMMARY_LIMIT` and count as `design.md` Decision 1 says. Start the refusal with `The summary is <counted length> characters long without its images`. Update the comment on `SUMMARY_LIMIT`.
- [x] 1.3 After writing the lead's test of task 2.1, in the `summary` description of `set_stage`, change `at most 800 characters.` to `at most 800 characters; embedded images do not count.`

## 2. Instructions

- [x] 2.1 In `test/prompts.test.ts`, write the two tests named under `## Scenario checks` for `role-instructions`. Use `hasLines` with the exact lines below. For the lead, pass `section(read("lead.md"), "Merge")`. The lead's test also checks the `summary` description: move the code that loads the extension and reads it out of the test `the lead passes a short summary at monitor and done` into a function `summaryDescription(): Promise<string>`, use it in both tests, and assert that it includes `at most 800 characters; embedded images do not count.`
- [x] 2.2 In `prompts/lead.md`, add this line right after the line that starts with "- The `summary` you pass to `set_stage`":

  ```text
  - For work with a visible result, put screenshots of the final code after the text of the summary, each as `![<what it shows>, <commit>, <time>](</absolute/path.png>)`. They do not count toward the 800 characters. The implementer reports them; if they are missing, ask for them before the archive message. If a live preview runs, check that it answers, then add its link after the screenshots. If no screenshot can be taken, say so in the text and go on. Work with no visible result needs none.
  ```

- [x] 2.3 In `prompts/implementer.md`, add this line right before the line that starts with "- If the brief or the change is wrong":

  ```text
  - When the work has a visible result, take screenshots of it after your last code commit and before you report. Take them again after each later fix that changes what is visible. Save them in the scratch folder and never commit them. Report each file's absolute path, what it shows, the commit and the time. If you have no way to take one, report that instead.
  ```

## 3. Finish

- [x] 3.1 Run all plugin tests with `node bin/test.mjs` in `plugins/lifecycle`, and `pnpm check` at the root. Commit and push.

## Scenario checks

### task-recap

#### set_stage stores the lead's summary

- A summary is stored when entering done and replaced by a later call: `node --test --test-reporter=tap --test-name-pattern="^a summary is stored when entering done and replaced by a later call$" plugins/lifecycle/test/lifecycle-close.test.ts | grep -Ec "^ok [0-9]+ - a summary is stored when entering done and replaced by a later call$"`
- A missing, blank or too long summary is refused when entering monitor or done: `node --test --test-reporter=tap --test-name-pattern="^a missing, blank or too long summary is refused when entering monitor or done$" plugins/lifecycle/test/lifecycle-close.test.ts | grep -Ec "^ok [0-9]+ - a missing, blank or too long summary is refused when entering monitor or done$"`

#### Embedded images do not count toward the summary limit

- Screenshots do not count toward the limit and reach the merge card unchanged: `node --test --test-reporter=tap --test-name-pattern="^screenshots in the summary do not count toward its limit and reach the merge card unchanged$" plugins/lifecycle/test/lifecycle-merge-card.test.ts | grep -Ec "^ok [0-9]+ - screenshots in the summary do not count toward its limit and reach the merge card unchanged$"`

### role-instructions

#### The lead puts screenshots of visible work in the summary

- The lead puts screenshots and a live preview in the summary: `node --test --test-reporter=tap --test-name-pattern="^the lead puts screenshots and a live preview in the summary$" plugins/lifecycle/test/prompts.test.ts | grep -Ec "^ok [0-9]+ - the lead puts screenshots and a live preview in the summary$"`

#### The implementer takes screenshots of visible work

- The implementer takes screenshots of visible work and reports them: `node --test --test-reporter=tap --test-name-pattern="^the implementer takes screenshots of visible work and reports them$" plugins/lifecycle/test/prompts.test.ts | grep -Ec "^ok [0-9]+ - the implementer takes screenshots of visible work and reports them$"`
