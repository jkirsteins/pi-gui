---
id: TASK-173
title: 'Backlog viewer: "All repositories" merged view'
status: To Do
assignee: []
created_date: '2026-12-06T22:32:58Z'
updated_date: '2026-12-13T17:25:01Z'
labels:
  - backlog
  - ux
dependencies: []
priority: low
type: feature
ordinal: 171000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the backlog viewer (in design as of 2026-12-06, worktree can-we-add-a-way-f-3f7da0) shows one repository's backlog at a time, switched with a repo picker next to the "Backlog" title. The user agreed to leave a merged view of every repository's backlog for later.

What it would add: an "All repositories" entry in the repo picker that merges every registered repository's Backlog.md tasks into one list or board, with a repository tag on each row and card.

Known costs found while prototyping:
- Task IDs clash across repositories (each has its own TASK-1), so every row needs the repo tag and every link (thread title chip, Start thread) must carry the repository too.
- Sort by manual order (ordinal) has no meaning across repositories; the merged view should default to priority or recently updated.
- Overlaps with TASK-24 (Chief: one cross-task entry point with repo registry and task ledger); settle which of the two owns cross-repo browsing.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The repo picker offers All repositories when two or more registered repositories have a backlog
- [ ] #2 In the merged view each row and card shows its repository, and opening a task or starting a thread uses that repository
- [ ] #3 Tasks with the same ID in two repositories both appear and open the right task
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:25:01Z

---

Closed in the 2026-12-13 backlog trim: speculative or nice-to-have with no current demand. Restore it when it becomes a priority.

---
<!-- COMMENTS:END -->
