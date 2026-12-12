---
id: TASK-230
title: 'Backlog viewer: cache repository picker counts until the backlog changes'
status: In Progress
assignee: []
created_date: '2026-12-07T16:20:01Z'
updated_date: '2026-12-12T14:51:22Z'
labels:
  - backlog
  - performance
dependencies: []
parent_task_id: TASK-281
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

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-09 lag probe data (TASK-246): `ipc:pi-gui:list-backlog-repositories` blocks Electron main about 135 ms per call (p95 166 ms, max 221 ms), 4-9 calls/h in real use, before and after TASK-147. Caching the counts should remove this; also check that the uncached path does not do synchronous file reads on main.

Picked up by the TASK-281 epic workflow. OpenSpec change: cache-backlog-picker-counts.
<!-- SECTION:NOTES:END -->
