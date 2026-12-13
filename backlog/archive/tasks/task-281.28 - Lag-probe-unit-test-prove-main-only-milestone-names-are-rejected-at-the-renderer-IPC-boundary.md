---
id: TASK-281.28
title: >-
  Lag probe unit test: prove main-only milestone names are rejected at the
  renderer IPC boundary
status: To Do
assignee: []
created_date: '2026-12-12T20:55:38Z'
updated_date: '2026-12-13T17:38:48Z'
labels:
  - desktop
  - performance
  - tests
dependencies: []
references:
  - apps/desktop/tests/unit/lag-probe.spec.ts
  - apps/desktop/electron/diagnostics/lag-probe-core.ts
parent_task_id: TASK-281
priority: low
type: task
ordinal: 406000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #113 (TASK-255, lag probe startup milestones). The unit test at apps/desktop/tests/unit/lag-probe.spec.ts:113 checks the recorded output when a renderer batch forges a main-only milestone name (for example app-ready). But app-ready is already recorded by then, so the once-per-name rule hides the case where the decoder wrongly accepts it. A decoder mutation that accepts main-only names still passed the test. The current implementation does reject these names. Fix: forge a main-only name that has not been recorded yet, or assert on the decoder directly, so the test fails if the boundary accepts it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The unit test fails when the renderer batch decoder accepts a main-only milestone name, and passes with the current decoder
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:38:48Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
