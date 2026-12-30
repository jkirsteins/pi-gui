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

## Review fix round 1

The finding is accepted. Paths are under `plugins/lifecycle/`. No scenario text and no check command changes.

- [x] R1.1 Finding 1 (rule 1: a run reproduces the defect). The length check removes image markup inside code, but the app draws that markup as text. So a summary with 801 characters of text is accepted. The spec says that all text other than embedded images counts. The same happens after a backslash (`\![a](/b.png)`), so one pattern fixes both.
  - Test first. In `test/lifecycle-merge-card.test.ts`, add this test right after the test `screenshots in the summary do not count toward its limit and reach the merge card unchanged`. Before the fix it fails on the first literal: the reply is `Stage is now monitor.` and has no `801`.

  ````ts
  test("image markup in code or after a backslash counts toward the summary limit", async () => {
    const image = "![Board](</tmp/scratch folder/board.png>)";
    const t = await setUp({ state: { summary: "old" } });
    try {
      for (const literal of [`\`${image}\``, `\`\`\`\n${image}\n\`\`\``, `\\${image}`]) {
        const summary = `${"x".repeat(799 - literal.length)}\n\n${literal}\n\n${image}`;
        const reply = await t.setStage({ stage: "monitor", summary });
        assert.match(reply, /801/, literal);
        assert.equal(readState(t.wt)?.summary, "old", literal);
      }
    } finally {
      t.restore();
    }
  });
  ````

  - Then, in `extensions/lifecycle.ts`, replace the constant `MARKDOWN_IMAGE` and its comment with:

  ```ts
  /**
   * An escaped character, code, or (group 2) an embedded image and the white space after it. The first
   * two are matched so that image markup in them stays text. The caption excludes `[` to stay linear.
   */
  const TEXT_OR_IMAGE =
    /\\.|(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)|(!\[[^[\]\n]*\]\((?:<[^<>\n]*>|[^()<>\s]*)\)\s*)/gs;
  ```

  - In the same file, replace the line `const summaryLength = summary.replace(MARKDOWN_IMAGE, "").trim().length;` with:

  ```ts
      const summaryLength = summary
        .replace(TEXT_OR_IMAGE, (match: string, _ticks?: string, image?: string) =>
          image ? "" : match,
        )
        .trim().length;
  ```

  - Run all of `test/lifecycle-merge-card.test.ts` and `test/lifecycle-close.test.ts`, and `pnpm check` at the root.
  - Commit the fix, the test, `tasks.md` and `design.md` together, and push. The designer already updated Decision 1 and the spikes in `design.md`.

No finding was refuted.

## Review fix round 2

The finding is accepted. The fix replaces the pattern of round 1 with a simpler rule: image markup never counts, wherever it stands. Paths are under `plugins/lifecycle/`. The scenario "Screenshots do not count toward the limit and reach the merge card unchanged" is reworded. Its name and its check command stay the same.

- [x] R2.1 Finding 1 (rule 1: a run reproduces the defect). The pattern of round 1 pairs two backticks in separate paragraphs as code. It then counts a real image between them, and refuses a summary of 800 characters.
  - Test first. In `test/lifecycle-merge-card.test.ts`, in the test `screenshots in the summary do not count toward its limit and reach the merge card unchanged`, replace everything from its first line down to the line before `const t = await setUp({ state: { summary: "old" } });` with:

  ```ts
  test("screenshots in the summary do not count toward its limit and reach the merge card unchanged", async () => {
    const images =
      "\n\n![Before the change, abc1234, 10:00](</tmp/scratch folder/before.png>)\n\n" +
      "![After the change, abc1234, 10:01](/tmp/scratch/after.png)\n\n";
    // The backtick before the images and the one after them are in separate paragraphs.
    const tail = "[Live preview](http://localhost:5173/) `\n\n";
    // Without the images and the white space after each, the text, `tail` and two backticks remain.
    const summary = (length: number) => {
      const head = `${"x".repeat(length - tail.length - 6)} \``;
      return `${head}${images}${tail}\`![Example](/tmp/example.png)\``;
    };
  ```

  - Keep the rest of that test as it is. Before the fix it fails: the reply to `summary(801)` gives another number than 801.
  - In the same file, delete the whole test `image markup in code or after a backslash counts toward the summary limit`. The new rule says the opposite.
  - In `extensions/lifecycle.ts`, replace the constant `TEXT_OR_IMAGE` and its comment with:

  ```ts
  /** An image and the white space after it, in code too. The caption excludes `[` to stay linear. */
  const MARKDOWN_IMAGE = /!\[[^[\]\n]*\]\((?:<[^<>\n]*>|[^()<>\s]*)\)\s*/g;
  ```

  - In the same file, replace the whole statement `const summaryLength = summary.replace(TEXT_OR_IMAGE, ...).trim().length;` with:

  ```ts
      const summaryLength = summary.replace(MARKDOWN_IMAGE, "").trim().length;
  ```

  - Run all of `test/lifecycle-merge-card.test.ts` and `test/lifecycle-close.test.ts`, and `pnpm check` at the root.
  - Commit the fix, the test, `tasks.md`, `design.md` and `specs/task-recap/spec.md` of this change together, and push. The designer already edited the spec and the design.

No finding was refuted.
