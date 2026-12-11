---
id: TASK-281.5
title: >-
  Main: stop structuredClone of all orchestration children on every state
  projection
status: To Do
assignee: []
created_date: '2026-12-10T10:26:17Z'
labels:
  - desktop
  - performance
dependencies: []
references:
  - apps/desktop/electron/application/app-store.ts
  - TASK-279
parent_task_id: TASK-281
priority: medium
type: enhancement
ordinal: 313000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while designing TASK-279 (2026-12-10). orchestrationState() in apps/desktop/electron/application/app-store.ts structuredClones all orchestration children on every projection, for example on each refreshState. On the user's real data (270 children, 15 MB, mostly evidence) one clone takes about 25 ms of main-thread time. This is outside the ui-state.write tag, so the lag probe does not show it under persistence.

Direction: share unchanged child objects (immutable updates) instead of deep-cloning the whole list, or clone only changed children. Note the stale-queued bug filed with this task makes it worse, because stuck supervision loops trigger frequent reconciles.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A state projection with no orchestration child change does not deep-copy the children, checked by an automated test
- [ ] #2 With 270 children of real size, a projection costs under 2 ms of main-thread time for the children part, checked by an automated test
<!-- AC:END -->
