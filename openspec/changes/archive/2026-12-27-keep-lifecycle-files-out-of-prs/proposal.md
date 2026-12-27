## Why

In TASK-473.17 (PR #270) a reviewer committed the gitignored review log `.pi-gui/bundled-plugins/lifecycle/review-log.md` with `git add -f`. Its lead's brief told it to commit and push the log. `lead.md` names the log path, and rule 6 of `always.md` says to commit and push all work. The log is kept out of git only through `.git/info/exclude`, so nothing in the instructions said it must stay local.

The repository also tracks three files that its `.gitignore` rules ignore. The user wants no tracked file to be gitignored.

## What Changes

- Add a `.gitignore` with `!dist/` and `!dist/desktop.js` to `examples/desktop-extensions/github/`, `trace/` and `usage/`. This is the same file that `pr-review/` and `test-runs/` already have. The three browser bundles stay tracked and are no longer ignored.
- Add one sentence next to the review log path in `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/reviewer.md`: "This file is local to this machine and is never committed or pushed."
- No guard, gate, test or rule about `git add -f` or lifecycle file names. Force-add stays as it is today.

## Capabilities

### New Capabilities

- `tracked-ignored-files`: no tracked file in the repository is gitignored, and the lifecycle instructions say the review log is local.

### Modified Capabilities

None.

## Impact

- New files: `examples/desktop-extensions/{github,trace,usage}/.gitignore`.
- Edited: `plugins/lifecycle/prompts/lead.md`, `plugins/lifecycle/prompts/reviewer.md`, `plugins/lifecycle/test/prompts.test.ts`.
- No code, build, CI or packaging change.
