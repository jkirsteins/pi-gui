---
id: TASK-281.13
title: 'Test helper selectSession: wait until the composer accepts typing'
status: To Do
assignee: []
created_date: '2026-12-11T19:26:03Z'
updated_date: '2026-12-13T17:44:19Z'
labels:
  - desktop
  - testing
  - performance
dependencies: []
references:
  - apps/desktop/tests/helpers/electron-app.ts
  - TASK-204.4
parent_task_id: TASK-281
priority: high
type: bug
ordinal: 368000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found 2026-12-11 in the review of PR #95 (TASK-204.4, instant thread and workspace selection).

After TASK-204.4, clicking a thread shows it at once, before main answers. Until main answers, the composer is empty, marked busy and refuses typing.

The shared Playwright helper `selectSession` (apps/desktop/tests/helpers/electron-app.ts, around line 1912) clicks a thread and waits only until the header shows its title. The header now changes at once, so the helper can return before the composer accepts typing. A test that types right after it can lose its typing when main is slow (loaded machine), which makes tests flaky. 56 test files call selectSession; how many type right after it was not checked.

PR #95 gave only its own new test file a local helper that waits until the composer is not busy. The shared helper was left unchanged.

The race is caused by TASK-204.4, so it can make other e2e tests flaky under load until fixed.

Fix direction: make selectSession also wait until the composer is not busy, remove PR #95's local copy so there is one wait in one place, and run the core suite. No wall-clock waits.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 selectSession returns only once the selected thread's composer accepts typing
- [ ] #2 PR #95's local wait helper is replaced by the shared helper
- [ ] #3 The core e2e suite passes with selectSession changed
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:44:19Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-364 (desktop test suites pass reliably on jk), which now carries this task's text in its notes.

---
<!-- COMMENTS:END -->
