---
id: TASK-360.47
title: >-
  iOS transcript bottom pin may scroll to bottom when a size change coincides
  with the start of a drag
status: To Do
assignee: []
created_date: '2026-12-18T09:32:30Z'
updated_date: '2026-12-26T03:50:13Z'
labels:
  - ios
  - remote
  - ui
dependencies: []
parent_task_id: TASK-473
priority: low
type: bug
ordinal: 588000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from TASK-360.45 (PR #195). In apps/ios/Pi/Views/ThreadScreen.swift the transcript's bottom-pin observer (onScrollGeometryChange that scrolls to the end when sizes change and the previous offset was at the bottom) cannot tell a size change during the first movement of a user drag from one while idle. A stream update landing in the same geometry change as the drag start can still issue scrollTo based on the old sample, briefly fighting the user's drag. Not reproduced; no loop seen. Investigate after PR #195 merges (its fix round may change the pin).

Related tasks: TASK-360.45
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Starting a drag away from the bottom while the transcript is streaming never snaps the transcript back to the bottom
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-26T03:50:13Z

---

Duplicate of TASK-473.9: merged into it in the 2026-12-26 reshape of TASK-473 (desktop and phone share one client core).

---
<!-- COMMENTS:END -->
