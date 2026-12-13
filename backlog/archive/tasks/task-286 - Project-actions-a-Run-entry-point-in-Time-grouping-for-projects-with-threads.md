---
id: TASK-286
title: 'Project actions: a Run entry point in Time grouping for projects with threads'
status: To Do
assignee: []
created_date: '2026-12-09T20:58:46Z'
updated_date: '2026-12-13T17:41:19Z'
labels:
  - desktop
  - ux
  - actions
dependencies:
  - TASK-283
references:
  - TASK-283
  - apps/desktop/src/features/threads/sidebar.tsx
priority: low
type: enhancement
ordinal: 295000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-283 puts the Run button (start a discovered script in the primary checkout) on the sidebar project header row. In Time grouping (the app default) a project header row is shown only for projects without threads, so busy projects have no Run button there. The user chose on 2026-12-09 to ship TASK-283 that way and track a better entry point here. Run rows, Stop and the run view already work in Time grouping.

Candidates: a command palette entry per script (already listed as a follow-up in TASK-283), a Run button in the Threads section header that asks for the project, or always showing project headers in Time grouping (rejected for TASK-283 because it changes the Time layout for everyone).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In Time grouping, a user can start a discovered script of a project that has threads without switching to Folder grouping
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:41:19Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
