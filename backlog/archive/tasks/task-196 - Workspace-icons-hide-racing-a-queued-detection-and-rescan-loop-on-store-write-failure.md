---
id: TASK-196
title: >-
  Workspace icons: hide racing a queued detection, and rescan loop on store
  write failure
status: To Do
assignee: []
created_date: '2026-12-06T23:56:12Z'
updated_date: '2026-12-13T17:26:10Z'
labels:
  - workspace-icon
dependencies: []
priority: medium
type: bug
ordinal: 193000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the PR #31 review (workspace-auto-icon), apps/desktop/electron/workspace/workspace-icons/owner.ts:59-114.
1) If "Hide icon" runs while a detection for the same workspace is queued or running, the detection's setIcon/setNone lands after setHidden and overwrites the hidden outcome.
2) When detectNow throws (e.g. store write fails), nothing is stored, so every later refreshState calls ensureDetected and queues a full scan again.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Hiding an icon while its detection is queued or running leaves the project hidden after detection finishes
- [ ] #2 A failing icon store write does not trigger a new scan on every state refresh
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:26:10Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
