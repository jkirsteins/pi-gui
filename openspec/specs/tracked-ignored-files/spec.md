# tracked-ignored-files Specification

## Purpose

TBD - created by archiving change keep-lifecycle-files-out-of-prs. Update Purpose after archive.

## Requirements

### Requirement: No tracked file is gitignored
The repository SHALL track no file that its ignore rules ignore. The example browser bundles `examples/desktop-extensions/{github,trace,usage}/dist/desktop.js` SHALL stay tracked and SHALL be un-ignored by a `.gitignore` in each example folder, as in `pr-review/` and `test-runs/`.

#### Scenario: git lists no ignored tracked file
- **WHEN** `git ls-files -ci --exclude-standard` runs at the top of the repository
- **THEN** it prints nothing
- **Verified by:** `test -z "$(git ls-files -ci --exclude-standard)"`

### Requirement: The review log is named as local
`plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/reviewer.md` SHALL each say, next to the review log path, word for word: "This file is local to this machine and is never committed or pushed."

#### Scenario: lead and reviewer instructions say the review log stays local
- **WHEN** the prompt test reads `lead.md` and `reviewer.md`
- **THEN** each file has a line that names `.pi-gui/bundled-plugins/lifecycle/review-log.md` and contains the sentence "This file is local to this machine and is never committed or pushed."
- **Verified by:** `cd plugins/lifecycle && node --test test/prompts.test.ts`
