---
id: TASK-43
title: check-specs stderr-truncation test reliably catches the regression
status: To Do
assignee: []
created_date: '2026-12-05T18:29:54Z'
labels:
  - lifecycle
  - review-note
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/1
priority: low
type: chore
ordinal: 43000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note on PR #1: the test "the whole output of a failing check reaches stderr" in plugins/lifecycle/test/check-specs.test.ts relies on timing (a slow stderr reader). Against the old script that called process.exit right after writing, it failed 12 of 13 runs but passed once, so a reintroduced process.exit could occasionally slip through.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Against a check-specs.mjs that calls process.exit right after writing to stderr, the test fails in 20 of 20 runs
- [ ] #2 Against the current check-specs.mjs, the test passes in 20 of 20 runs
<!-- AC:END -->
