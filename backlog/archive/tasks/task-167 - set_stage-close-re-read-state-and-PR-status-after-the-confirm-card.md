---
id: TASK-167
title: 'set_stage close: re-read state and PR status after the confirm card'
status: To Do
assignee: []
created_date: '2026-12-06T22:10:43Z'
updated_date: '2026-12-13T17:31:05Z'
labels:
  - lifecycle
dependencies: []
priority: low
type: bug
ordinal: 165000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #37 (OpenSpec change close-task-without-merging). In plugins/lifecycle/extensions/lifecycle.ts, the set_stage close path (outcome: "closed") reads the task state and the pull request state before showing the "Close without merging" confirm card. It does not read them again after the user answers. If something writes the task state while the card is open (for example the archive offer's "Keep open", or another set_stage), that write is overwritten. A pull request opened or merged while the card is open is not noticed either. The design approval path already re-checks its spec fingerprint after its card; the close path could do the same.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After the close card is confirmed, set_stage re-reads the task state and the pull request state before writing, and refuses if the pull request became open or merged
- [ ] #2 A test shows that a state field written while the close card is open is kept
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:31:05Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
