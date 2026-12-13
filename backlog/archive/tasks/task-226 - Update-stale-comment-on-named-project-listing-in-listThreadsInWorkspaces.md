---
id: TASK-226
title: Update stale comment on named-project listing in listThreadsInWorkspaces
status: To Do
assignee: []
created_date: '2026-12-07T14:10:06Z'
updated_date: '2026-12-13T17:33:53Z'
labels: []
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/52
  - apps/desktop/electron/orchestration/app-store-orchestration.ts
priority: low
type: chore
ordinal: 234000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #52 (OpenSpec change same-project-thread-messaging).

The comment at apps/desktop/electron/orchestration/app-store-orchestration.ts:2096 (doc comment of listThreadsInWorkspaces) says that naming the caller's own project lists exactly what listThreadsForContext lists. Since PR #52, naming the project (and `*`) also lists threads in the project's other worktrees as `other_worktree`. The comment describes the old behaviour and should be updated to match.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The comment on listThreadsInWorkspaces describes that the caller's own project lists its default listing plus threads in its other worktrees
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:33:53Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
