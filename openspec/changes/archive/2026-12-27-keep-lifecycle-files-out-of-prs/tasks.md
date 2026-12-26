## 1. Un-ignore the example bundles

- [x] 1.1 Create `examples/desktop-extensions/github/.gitignore`, `examples/desktop-extensions/trace/.gitignore` and `examples/desktop-extensions/usage/.gitignore`. Each holds exactly the two lines of `examples/desktop-extensions/pr-review/.gitignore`: `!dist/` and `!dist/desktop.js`. Do not touch the bundles.
- [x] 1.2 Run `test -z "$(git ls-files -ci --exclude-standard)"` at the repository top. It must exit 0. Run `git status --porcelain` and confirm no bundle shows as deleted or changed.

## 2. Name the review log as local

- [x] 2.1 Write the test first in `plugins/lifecycle/test/prompts.test.ts`: `test("the lead and the reviewer say the review log is local and never committed", ...)`. For each of `lead.md` and `reviewer.md`, assert that some line contains both `.pi-gui/bundled-plugins/lifecycle/review-log.md` and `This file is local to this machine and is never committed or pushed.` Run `cd plugins/lifecycle && node --test test/prompts.test.ts` and see it fail.
- [x] 2.2 In `plugins/lifecycle/prompts/lead.md`, Review section, append the sentence to the line `- Findings live in \`.pi-gui/bundled-plugins/lifecycle/review-log.md\`, one per line: ...`. In `plugins/lifecycle/prompts/reviewer.md`, append it to the first line that names the review log (`- First run \`gh pr view --json headRefOid\` and write the head commit SHA at the top of ...`). Rerun the test file; it must pass.
- [x] 2.3 Commit the change folder with these edits and push.
