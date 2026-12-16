---
id: TASK-408
title: >-
  Rust generated-file tests must not write tracked files when
  PI_REMOTE_UPDATE_GENERATED leaks into pre-push
status: To Do
assignee: []
created_date: '2026-12-16T08:02:45Z'
labels:
  - tooling
  - remote
dependencies: []
priority: low
type: bug
ordinal: 499000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the review of PR #162 (TASK-360.20, OpenSpec change ios-rust-guardrails) as a NOTE, outside that change's blocking bar.

The Rust generated-file tests rewrite tracked outputs when `PI_REMOTE_UPDATE_GENERATED=1` is set in the environment. This predates TASK-360.20. Since that task, `pnpm check:rust` also runs from the pre-push hook, which must be check-only. An inherited variable would make a push change tracked files. Fix it by clearing the variable in `scripts/check-rust.mjs`, or by failing when it is set during a check.

Related tasks: TASK-360.20
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 pnpm check:rust and the pre-push hook never write tracked files, even when PI_REMOTE_UPDATE_GENERATED=1 is set, with a test proving it
<!-- AC:END -->
