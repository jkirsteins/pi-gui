---
id: TASK-281.10
title: 'Turn gate: bound turnRefs to live requests and reservations'
status: To Do
assignee: []
created_date: '2026-12-10T23:47:15Z'
updated_date: '2026-12-13T17:37:59Z'
labels:
  - performance
  - threads
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/82
parent_task_id: TASK-281
priority: low
type: chore
ordinal: 339000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #82 (TASK-187, OpenSpec change turn-slots-and-load-pause): apps/desktop/electron/application/app-store.ts:422 `turnRefs` keeps a ref for every keyed turn start the app has ever seen, even after the turn gate has drained it or its project was removed. Over a long session this grows without bound. Bound it to live gate requests and reservations: drop a ref once its request is granted/withdrawn and its reservation released, and when a project is removed.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a start is granted and its turn ends, or its request is withdrawn, turnRefs no longer holds its key
- [ ] #2 Removing a project drops its keys from turnRefs
- [ ] #3 A unit test shows turnRefs size returns to zero after a burst of starts drains
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:37:59Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
