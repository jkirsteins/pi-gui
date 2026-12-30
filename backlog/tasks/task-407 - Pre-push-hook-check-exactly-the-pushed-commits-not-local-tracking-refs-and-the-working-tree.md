---
id: TASK-407
title: >-
  Pre-push hook: check exactly the pushed commits, not local tracking refs and
  the working tree
status: To Do
assignee: []
created_date: '2026-12-16T08:02:42Z'
labels:
  - tooling
  - ios
dependencies: []
priority: low
type: enhancement
ordinal: 498000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the review of PR #162 (TASK-360.20, OpenSpec change ios-rust-guardrails) as a NOTE, outside that change's blocking bar.

The pre-push hook from `scripts/git-hooks.mjs` picks the commits to inspect from local remote-tracking refs, and it runs check:ios / check:rust on the current working tree. This follows the approved design, but has gaps. A stale remote-tracking ref can hide a commit the server no longer has. A dirty working tree, or a push of a ref other than HEAD, can pass the checks on files other than those being pushed. A possible fix is to run the checks on a clean checkout of each pushed tip, or to refuse a dirty tree.

Related tasks: TASK-360.20, TASK-367
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Pre-push checks the content of the pushed commits, not a dirty working tree or a different local ref, with a test proving each case
<!-- AC:END -->
