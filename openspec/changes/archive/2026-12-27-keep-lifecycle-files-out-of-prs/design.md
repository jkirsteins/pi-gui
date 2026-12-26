## Context

`git ls-files -ci --exclude-standard` lists three tracked files that are gitignored: `examples/desktop-extensions/{github,trace,usage}/dist/desktop.js`. The root `.gitignore` rule `dist/` (line 5) ignores them. The user first asked to untrack them, then chose to keep them tracked and un-ignore them (option A), because untracking breaks CI.

The review log leaked in PR #270 because a lead's brief told its reviewer to commit and push it. The instructions name the log path but never say it stays local.

## Goals / Non-Goals

**Goals:**
- No tracked file is gitignored.
- `lead.md` and `reviewer.md` say the review log is local and never committed or pushed.

**Non-Goals:**
- Any guard, gate, test or rule about `git add -f` or lifecycle file names. The user said: "Keep force add as is - something that expects approval."
- Any change to how the review log is written, read or used by the gates.
- PR #270's own copy of the review log. That PR removes it separately.

## Decisions

- Un-ignore the bundles with a `.gitignore` in each example folder, holding `!dist/` and `!dist/desktop.js`. This copies what `pr-review/` and `test-runs/` already do. Alternative rejected: `git rm --cached` the bundles. That breaks CI (see Assumptions).
- Append the sentence to the existing line that names the log path, so it sits next to the path.

## Assumptions (checked)

- The bundles must stay tracked. CI runs `pnpm check` -> `test:baseline` -> `test:extension-examples` (package.json:30, :43). That runs `build:check` for github, usage and trace. `build.mjs --check` reads the checked-in `dist/desktop.js` and throws "browser bundle is missing" when the file is absent (examples/desktop-extensions/github/build.mjs:26-35). `docs/architecture.md:103` calls it "a checked-in build". The desktop e2e specs extension-github-view, extension-usage-view and extension-trace-view load the examples from the repository.
- Spike, in a scratch git repo in /tmp holding the root `.gitignore` and the four example folders: with the `pr-review` `.gitignore` copied into github, trace and usage, `git add .` stages all four `dist/desktop.js` files, `git ls-files -ci --exclude-standard` prints nothing, and another file in `github/dist/` stays ignored (by the root rule `*.js`, line 25).
- Today `git ls-files -ci --exclude-standard` in this worktree prints exactly the three bundles, so the scenario check fails before the change.

## Risks / Trade-offs

- A new tracked-but-ignored file added later makes the first scenario check fail. That is the intent.
- The prompt sentence is advice. A brief can still ask a worker to force-add. The user accepted this and wants no guard.

## Review bar

The checks prove two things. First, that no tracked file is gitignored at the checked commit. Second, that `lead.md` and `reviewer.md` each have the exact sentence on a line that names the review log path. They do not prove that agents follow the sentence, or that the example bundles are current. The existing `build:check` steps in CI cover the bundles.
