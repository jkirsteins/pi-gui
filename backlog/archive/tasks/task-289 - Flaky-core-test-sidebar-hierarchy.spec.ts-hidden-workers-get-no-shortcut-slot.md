---
id: TASK-289
title: >-
  Flaky core test sidebar-hierarchy.spec.ts: "hidden workers get no shortcut
  slot"
status: To Do
assignee: []
created_date: '2026-12-09T22:51:11Z'
updated_date: '2026-12-13T17:43:37Z'
labels:
  - desktop
  - tests
  - flaky
dependencies: []
references:
  - apps/desktop/tests/core/sidebar-hierarchy.spec.ts
priority: low
type: bug
ordinal: 298000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found on 2026-12-09 while fixing review findings on PR #67 (TASK-283, project actions). Running `apps/desktop/tests/core/sidebar-hierarchy.spec.ts` as a whole file with `--repeat-each 3` fails intermittently on "hidden workers get no shortcut slot" (Cmd+2 does not select "Next thread"), and once on "top-level titles line up in workspace grouping". It failed the same way with the base branch's `thread-groups.ts`, so the PR did not cause it. Each test passed 12 of 12 times when run on its own. Likely an ordering or timing dependency between tests in the file.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 sidebar-hierarchy.spec.ts passes 10 times in a row as a whole file with --repeat-each
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:43:37Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-364 (desktop test suites pass reliably on jk), which now carries this task's text in its notes.

---
<!-- COMMENTS:END -->
