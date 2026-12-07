---
id: TASK-227
title: >-
  Fix stale comment in listThreadsInWorkspaces about the caller's project
  listing
status: To Do
assignee: []
created_date: '2026-12-07T14:25:53Z'
labels: []
dependencies: []
type: chore
ordinal: 235000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In apps/desktop/electron/orchestration/app-store-orchestration.ts (around line 2096, the doc comment of listThreadsInWorkspaces), the comment says the caller's own project lists exactly what listThreadsForContext lists. Since PR #52 (same-project thread messaging) it also lists threads in the project's other worktrees as other_worktree. Update the comment. Found in review round 1 of PR #52 (NOTE).
<!-- SECTION:DESCRIPTION:END -->
