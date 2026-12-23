---
id: TASK-437.3
title: Fresh implementer per phase instead of one long-running implementer
status: To Do
assignee: []
created_date: '2026-12-17T10:21:59Z'
labels: []
dependencies: []
parent_task_id: TASK-437
type: enhancement
ordinal: 563000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Today one implementer serves the whole task (build, gate failures, PR description, review fix rounds, final archive commit), so its context grows and gets compacted. Idea: archive the build implementer when review starts and start a fresh implementer for each review fix round, handing over through the approved change, tasks.md, gate output, git history and the designer's "Review fix round N" section. Keep reusing the same implementer within build (gate failures are context it needs). Only one implementer alive at a time, so the TASK-90 duplicate problem does not return. Open design questions: what the handoff brief holds; whether the designer and reviewer should also be fresh per round; how the one-thread-per-role rule changes. Part of epic TASK-437.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Each review fix round is done by a fresh implementer thread and the previous one is archived
- [ ] #2 At most one implementer thread is unarchived at any time
- [ ] #3 Within build, gate failures still go to the same implementer
<!-- AC:END -->
