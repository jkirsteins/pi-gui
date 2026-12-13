---
id: TASK-294
title: 'Task summary card: derive display facts only while the card is open'
status: To Do
assignee: []
created_date: '2026-12-10T06:49:36Z'
updated_date: '2026-12-13T17:35:09Z'
labels:
  - desktop
  - performance
dependencies: []
references:
  - apps/desktop/src/features/task-summary/task-summary.tsx
priority: low
type: enhancement
ordinal: 302000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #70 (TASK-244.1, floating task summary). apps/desktop/src/features/task-summary/task-summary.tsx aggregates the transcript (turn count, usage) on every render and, for task threads, rebuilds a map of all sessions to find the lead, even while the card is closed. This puts work on the streaming and composer hot path. Move the derivation so it runs only when the card is open (or memoize on the inputs that matter).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With the task summary card closed, streaming a reply does not run the transcript aggregation or the session map build (checked by a unit test or a render-count probe)
- [ ] #2 The card still shows the same facts when opened, and the task-summary core spec passes
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:35:09Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
