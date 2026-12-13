---
id: TASK-93
title: >-
  Sidebar: worker summary should signal hidden workers that are waiting or
  failed
status: To Do
assignee: []
created_date: '2026-12-06T15:19:22Z'
updated_date: '2026-12-13T17:22:58Z'
labels:
  - sidebar
  - desktop
dependencies: []
priority: medium
type: enhancement
ordinal: 96000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #10 (fix-sidebar-thread-hierarchy). A collapsed parent's worker summary shows the child count and a spinner when a hidden worker is running. A hidden worker that is waiting on a question, failed, or has an unseen update gives no sign, so collapsing parents by default can hide a worker that needs the user. Decide which states roll up and how (for example the most urgent state wins: waiting > failed > running > unseen), and extend the summary's aria-label to match.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Which hidden-worker states roll up into the summary is decided with the user before code changes
- [ ] #2 A core test shows a collapsed parent's summary signals a hidden waiting worker and a hidden failed worker, with matching accessible names
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:22:58Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-74, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
