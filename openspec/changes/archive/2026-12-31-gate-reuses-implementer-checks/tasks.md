# Tasks

## 1. The new line

- [x] 1.1 Before the first push, run `git fetch origin jk`. If `git show origin/jk:plugins/lifecycle/prompts/implementer.md` contains "whole-repo suites", pull request #334 is merged: run `git merge origin/jk`. If it does not, merge nothing.
- [x] 1.2 In `plugins/lifecycle/test/prompts.test.ts`, write the test "the implementer makes its final pass with check_gate". Put it right after the test "the implementer does not stop to confirm a plan or ask what it can answer itself". Split `read("implementer.md")` into lines, find the index of the line that starts with `- After each scenario passes:`, and use `assert.equal` to compare the next line with the text in 1.3. See it fail.
- [x] 1.3 In `plugins/lifecycle/prompts/implementer.md`, add this line right after the line that starts with `- After each scenario passes:`. Copy it word for word: the eval tested exactly this text. Change no other line.

  ```text
  - In the build stage, when every scenario passes and is pushed, make your final pass over the scenario checks with `check_gate` and `stage: "pr"`, not by hand, also when `tasks.md` asks for a final run of every check. The gate into `pr` then skips every check that passed on the same code. If something fails, fix it, commit, push and call `check_gate` again.
  ```

- [x] 1.4 Run `node bin/test.mjs` in `plugins/lifecycle`. Commit and push.
- [x] 1.5 Put this in the pull request description: "If #334 merges first, git reports a conflict in `implementer.md`. Keep #334's two lines and put this change's line between them: `- After each scenario passes: commit and push. ...`, then `- In the build stage, ...`, then `- Run the repository's whole-repo suites ...`."

## Scenario checks

### role-instructions

#### The implementer makes its final pass with check_gate

- The final pass goes through check_gate: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the implementer makes its final pass with check_gate"`
  (about 2 s)

## Review fix round 1

The one finding is accepted. No scenario and no check command changes.

- [x] R1.1 (Rule 3: the check misses a failure that the review bar covers. The bar says the check proves the exact line at the exact place. When no line starts with `- After each scenario passes:`, `findIndex` returns -1, so `lines[at + 1]` is the first line of the file. The test then passes when the new line is there.) In `plugins/lifecycle/test/prompts.test.ts`, test "the implementer makes its final pass with check_gate", add this line between the `const at = ...` line and the `assert.equal(` call:

  ```ts
  assert.notEqual(at, -1);
  ```

  Change nothing else in the test, and do not change `implementer.md`. To prove the fix, edit `plugins/lifecycle/prompts/implementer.md` for a moment: delete the line that starts with `- After each scenario passes:` and move the line that starts with `- In the build stage` to the top of the file. Run the check under "Scenario checks": without the new assertion it exits 0, with it it exits 1. Undo that edit with `git checkout plugins/lifecycle/prompts/implementer.md`, and run the check again: it exits 0. Tick this task. Commit the test and `tasks.md`, and push.
