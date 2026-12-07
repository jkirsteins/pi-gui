---
id: TASK-230
title: 'Backlog viewer: cache repository picker counts until the backlog changes'
status: To Do
assignee: []
created_date: '2026-12-07T16:20:01Z'
labels:
  - backlog
  - performance
dependencies: []
priority: low
type: enhancement
ordinal: 237000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #41 (backlog-viewer). apps/desktop/src/features/backlog/backlog-view.tsx (around line 394) asks main to reread task counts for every repository each time the repository picker opens. design.md for the backlog-viewer change says counts are cached until that repository's backlog watcher fires. Each reread spawns one `backlog task list --json` per repository (about 180 ms each), so with many repositories the picker gets slow and does needless work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Opening the repository picker twice with no backlog file changes in between runs the backlog CLI for each repository at most once
- [ ] #2 After a file under a repository's backlog/ folder changes, the next picker open shows that repository's updated counts
<!-- AC:END -->
