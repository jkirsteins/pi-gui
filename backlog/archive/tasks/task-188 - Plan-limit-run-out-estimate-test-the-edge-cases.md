---
id: TASK-188
title: 'Plan limit run-out estimate: test the edge cases'
status: To Do
assignee: []
created_date: '2026-12-06T23:34:50Z'
updated_date: '2026-12-13T17:25:23Z'
labels:
  - usage
  - context-meter
  - tests
dependencies: []
priority: low
type: chore
ordinal: 185000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review notes from PR #24 (OpenSpec change plan-limit-run-out-estimate). They are non-blocking, and the code already behaves as designed. These are gaps in test coverage and small cleanups:

- No test covers "reached" before the 8% guard (a 100% reading early in the window should say "Limit reached").
- Boundaries are untested: exactly 8% elapsed, run-out exactly at reset, reset exactly now, used over 100%.
- No test covers a run-out time that has already passed showing "out in 0 min".
- In the core test apps/desktop/tests/core/context-meter-plan-limits.spec.ts, the second duration ("before reset") is always exactly 2 days. Its regex alternation could be tightened, and the assertion could tie each duration to its position.
- Add a short comment in that core spec on why it injects usage through emitTestSessionEvent.
- If the provider's clock is ahead of the local one, a reading reported after reset (while it is still before reset locally) shows "lasts" instead of no estimate. This is harmless; consider a guard reportedAt <= resetsAt.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:25:23Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
