---
id: TASK-81
title: >-
  Sidebar: lead titles truncate too early when a row has a worker summary and a
  stage badge
status: To Do
assignee: []
created_date: '2026-12-06T13:02:51Z'
updated_date: '2026-12-13T17:22:51Z'
labels:
  - sidebar
  - desktop
dependencies: []
priority: medium
type: enhancement
ordinal: 80000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
After fix-sidebar-thread-hierarchy (PR #10), a collapsed parent row shows its title, then a worker summary (count plus a spinner when a hidden worker runs), then the stage badge (for example "Review"), then the time. At the default sidebar width (about 235px) the title shrinks to a few characters (for example "Revi..."), which makes the main thread, the one users are meant to interact with, hard to identify. See openspec/changes/fix-sidebar-thread-hierarchy/screenshots/ (archived with the change after merge).

Options to decide between:
- A. Show the stage badge in a shorter form (initial letter or icon per stage, full name in tooltip and aria-label).
- B. Move the worker summary into the disclosure slot (count replaces or sits on the chevron) so it takes no title space.
- C. Hide the time on rows that have a summary or badge, showing it on hover only.
- D. Put the badge and summary on a second line under the title for lead threads.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 One option is chosen with the user before any code changes
- [ ] #2 At the default sidebar width, a collapsed lead row with a stage badge, a worker summary with a running spinner and a time shows at least 16 characters of its title, checked by a core test
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:22:51Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-74, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
