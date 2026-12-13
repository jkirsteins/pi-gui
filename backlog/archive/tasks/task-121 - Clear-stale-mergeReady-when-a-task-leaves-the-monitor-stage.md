---
id: TASK-121
title: Clear stale mergeReady when a task leaves the monitor stage
status: To Do
assignee: []
created_date: '2026-12-06T18:40:54Z'
updated_date: '2026-12-13T17:28:48Z'
labels: []
dependencies: []
priority: low
type: bug
ordinal: 121000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #18. `mergeReady` in .pi/task/state.json is carried over on every set_stage. If a task goes back from monitor (for example to build) and later returns, nameLead names the lead "[Ready]" from the stale flag until the next turn settles and gh re-checks. Clear mergeReady whenever the stage changes away from monitor.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After set_stage from monitor to any other stage and back to monitor, the lead is named [Monitor] until readiness is re-checked
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:28:48Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
