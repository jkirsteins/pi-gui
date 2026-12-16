---
id: TASK-360.20
title: >-
  iOS and Rust guardrails: pinned linters, formatter, workspace lints and commit
  hooks
status: Done
assignee: []
created_date: '2026-12-15T22:09:07Z'
updated_date: '2026-12-16T09:35:47Z'
labels:
  - ios
  - remote
  - tooling
dependencies:
  - TASK-360.8
parent_task_id: TASK-360
priority: medium
type: chore
ordinal: 493000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The user asked (2026-12-16) for state-of-the-art infrastructure guardrails for the iOS app: commit hooks, linters, warnings as errors and similar. They decided the split:
- TASK-360.8 creates the Xcode project with Swift 6 language mode, strict concurrency checking, and warnings as errors (`SWIFT_TREAT_WARNINGS_AS_ERRORS`, `GCC_TREAT_WARNINGS_AS_ERRORS`) in every configuration, test builds included.
- This task adds the rest.
- It lands right after TASK-360.8 and before the markdown subtask (TASK-360.19), so all later iOS code is written under the guardrails.

State today: the repo has no commit hooks at all (no husky, lefthook, pre-commit or core.hooksPath). `pnpm check:rust` runs cargo fmt --check, clippy with warnings denied, and the tests, but the root Cargo.toml has no `[workspace.lints]`. There is no CI for this epic (user decision; CI work is in TASK-367), so every guardrail runs locally: in the build, in hooks, and in the gate checks.

Decisions:
- **Hooks:** they are the repo's first, installed with `pnpm install` (lefthook or an equivalent). They run only on staged Swift and Rust files, so TypeScript work is unaffected.
- **Tool versions:** pinned in the repo, with no reliance on whatever is installed globally.
- **Existing code:** it must pass the new rules. Fix it or document each exception at its site. Do not loosen the rules globally to make it pass.

Needs: TASK-360.8 (the Xcode project and the Swift sources). TASK-360.19 waits on this task.

Part of TASK-360 (read its "Confirmed decisions" before starting).

Related tasks: TASK-360.8, TASK-360.19, TASK-367
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 SwiftLint in strict mode and Apple's swift-format, both pinned to fixed versions in the repository, run over the iOS app from one command such as pnpm check:ios, which exits non-zero on any finding
- [ ] #2 The root Cargo.toml defines shared [workspace.lints]: clippy pedantic where sensible, unsafe_code denied outside the FFI layer, and missing docs on public items of the crates the app ships; every crate inherits them and pnpm check:rust passes
- [ ] #3 A pre-commit hook, installed by pnpm install, formats and lints only the staged Swift and Rust files and blocks the commit on a finding; commits that touch no Swift or Rust files are not slowed down
- [ ] #4 A pre-push hook runs pnpm check:ios and pnpm check:rust when the pushed commits touch Swift or Rust files
- [ ] #5 The iOS build and test build still fail on any compiler warning, and a check proves each guardrail rejects a planted violation
- [ ] #6 The README of the iOS app lists every guardrail, the pinned tool versions, and how to install and run them
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: ios-rust-guardrails
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #162: https://github.com/jkirsteins/pi-gui/pull/162
<!-- SECTION:FINAL_SUMMARY:END -->
