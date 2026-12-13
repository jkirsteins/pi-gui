---
id: TASK-107
title: >-
  Desktop tests: make recency-bucket tests immune to a seed-then-render that
  crosses local midnight
status: To Do
assignee: []
created_date: '2026-12-06T16:00:50Z'
updated_date: '2026-12-13T17:17:16Z'
labels:
  - tests
  - desktop
dependencies: []
priority: low
type: bug
ordinal: 107000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #10 (fix-sidebar-thread-hierarchy). `apps/desktop/tests/core/sidebar-hierarchy.spec.ts:98-105` seeds interaction times as start of the local day plus a few seconds. If a run seeds just before local midnight and the app renders just after, every thread lands in "Last 7 days" and the time-grouping tests fail waiting for "Today". The window is a few seconds. `sidebar-recency.spec.ts` has the same kind of window. Per apps/desktop/tests/AGENTS.md a flake is a bug: give the app a fixed test clock (or make the tests compute the expected bucket from the same "now" the app uses) so the bucket never depends on wall-clock timing.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 sidebar-hierarchy and sidebar-recency time-grouping tests pass when seeding happens before local midnight and rendering after it, shown by a run with a controlled clock
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:17:16Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-240, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
