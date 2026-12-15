---
id: TASK-381
title: >-
  pi-remote-core: show the pairing, connection and mirror tests fail without
  their behaviour
status: To Do
assignee: []
created_date: '2026-12-14T14:53:29Z'
labels:
  - remote
  - rust
  - review-note
dependencies: []
priority: low
type: chore
ordinal: 462000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #137 (TASK-360.7, change remote-client-core). tasks.md asked for tests first, but the pairing, connection and mirror tests of crates/pi-remote-core were written together with the implementation, so they were never seen red. The implementer showed each check can fail with temporary mutations instead (listed in the PR). Consider adding a small kept mutation check, or recording the red runs, so the evidence is repeatable.

Related tasks: TASK-360.7 (source, PR #137), TASK-360 (epic).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Each pairing, connection and mirror scenario test of pi-remote-core has a recorded or repeatable run that fails when its behaviour is removed
<!-- AC:END -->
